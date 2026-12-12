import {
  LaunchProps,
  LocalStorage,
  Toast,
  getPreferenceValues,
  openExtensionPreferences,
  popToRoot,
  showToast,
} from "@raycast/api";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AirportAtisGroup,
  clampDisplayCount,
  fetchAtisReports,
  normalizeLocations,
} from "./atis";
import { AtisList } from "./components/AtisList";
import type { AtisListErrorState } from "./components/AtisList";
import { formatAllGroupsForClipboard } from "./components/atisPresentation";
import { loadRecentAirports, rememberAirports } from "./recentAirports";
import { SwimHttpError, SwimSessionExpiredError } from "./swim/client";
import { SwimSession } from "./swim/types";

interface ExtensionPreferences {
  userId: string;
  password: string;
  defaultLocations?: string;
  displayCount?: string;
}

interface GetAtisArguments {
  airports?: string;
}

interface StoredSession {
  userId: string;
  session: SwimSession;
}

const STORAGE_KEYS = {
  lastLocations: "swimatis:lastLocations",
  lastDisplayCount: "swimatis:lastDisplayCount",
  session: "swimatis:session",
} as const;

export default function GetAtisCommand(
  props: LaunchProps<{ arguments: GetAtisArguments }>,
) {
  const preferences = getPreferenceValues<ExtensionPreferences>();
  const initialDisplayCount = clampDisplayCount(preferences.displayCount, 5);

  const [searchText, setSearchText] = useState("");
  const [activeLocations, setActiveLocations] = useState<string[]>([]);
  const [recentAirports, setRecentAirports] = useState<string[]>([]);
  const [displayCount, setDisplayCount] = useState<number>(initialDisplayCount);
  const [groups, setGroups] = useState<AirportAtisGroup[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorState, setErrorState] = useState<AtisListErrorState | null>(null);

  const initializedRef = useRef(false);
  const requestIdRef = useRef(0);

  const runFetch = useCallback(
    async (locations: string[], count: number) => {
      const requestId = ++requestIdRef.current;
      const userId = preferences.userId?.trim() ?? "";
      const password = preferences.password ?? "";

      if (locations.length === 0) {
        setGroups([]);
        setIsLoading(false);
        setErrorState(null);
        return;
      }

      try {
        setRecentAirports(await rememberAirports(locations));
      } catch (error) {
        console.error("Failed to save recent airport codes", error);
      }

      if (!userId || !password) {
        setGroups([]);
        setIsLoading(false);
        setErrorState({
          title: "SWIM Credentials Required",
          message:
            "Enter your SWIM User ID and Password in Extension Preferences.",
          isAuthError: true,
        });
        return;
      }

      setIsLoading(true);
      setErrorState(null);

      try {
        const cachedSession = await loadCachedSession(userId);
        const result = await fetchAtisReports({
          credentials: { id: userId, password },
          locations,
          displayCount: count,
          cachedSession,
        });

        if (requestId !== requestIdRef.current) return;

        await Promise.all([
          saveCachedSession(userId, result.session),
          LocalStorage.setItem(
            STORAGE_KEYS.lastLocations,
            locations.join(", "),
          ),
          LocalStorage.setItem(STORAGE_KEYS.lastDisplayCount, String(count)),
        ]);

        setActiveLocations(locations);
        setDisplayCount(count);
        setGroups(result.groups);
      } catch (error) {
        if (requestId !== requestIdRef.current) return;

        const isAuthError = isAuthenticationFailure(error);
        if (isAuthError) {
          await LocalStorage.removeItem(STORAGE_KEYS.session);
        }

        const message = error instanceof Error ? error.message : String(error);
        const title = isAuthError
          ? "SWIM Authentication Failed"
          : "Failed to Fetch ATIS";

        setGroups([]);
        setErrorState({ title, message, isAuthError });
        await showToast({
          style: Toast.Style.Failure,
          title,
          message,
          primaryAction: isAuthError
            ? {
                title: "Open Preferences",
                onAction: () => {
                  void openExtensionPreferences();
                },
              }
            : undefined,
        });
      } finally {
        if (requestId === requestIdRef.current) {
          setIsLoading(false);
        }
      }
    },
    [preferences.password, preferences.userId],
  );

  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;

    async function bootstrap() {
      const argLocations = normalizeLocations(props.arguments?.airports ?? "");
      const [savedLocationsRaw, savedCountRaw, savedRecentAirports] =
        await Promise.all([
          LocalStorage.getItem<string>(STORAGE_KEYS.lastLocations),
          LocalStorage.getItem<string>(STORAGE_KEYS.lastDisplayCount),
          loadRecentAirports(),
        ]);
      const previousLocations = normalizeLocations(savedLocationsRaw ?? "");
      setRecentAirports(
        savedRecentAirports.length > 0
          ? savedRecentAirports
          : previousLocations,
      );

      const resolvedCount =
        savedCountRaw !== undefined
          ? clampDisplayCount(savedCountRaw, initialDisplayCount)
          : initialDisplayCount;
      setDisplayCount(resolvedCount);

      const resolvedLocations =
        argLocations.length > 0
          ? argLocations
          : normalizeLocations(
              savedLocationsRaw ?? preferences.defaultLocations ?? "",
            );

      setActiveLocations(resolvedLocations);

      if (resolvedLocations.length > 0) {
        await runFetch(resolvedLocations, resolvedCount);
      } else {
        setIsLoading(false);
      }
    }

    void bootstrap();
  }, [
    initialDisplayCount,
    preferences.defaultLocations,
    props.arguments?.airports,
    runFetch,
  ]);

  const searchQueryLocations = useMemo(
    () => normalizeLocations(searchText),
    [searchText],
  );

  const filteredGroups = useMemo(() => {
    const query = searchText.trim().toLowerCase();
    if (!query) return groups;

    return groups
      .map((group) => {
        if (group.airport.toLowerCase().includes(query)) {
          return group;
        }
        const matchingMessages = group.messages.filter(
          (message) =>
            message.rawText.toLowerCase().includes(query) ||
            (message.informationCode?.toLowerCase().includes(query) ?? false) ||
            (message.issueTimeGroup?.toLowerCase().includes(query) ?? false),
        );
        if (matchingMessages.length === 0) return null;
        return { ...group, messages: matchingMessages };
      })
      .filter((group): group is AirportAtisGroup => group !== null);
  }, [groups, searchText]);

  const allFormattedExport = useMemo(
    () => formatAllGroupsForClipboard(groups),
    [groups],
  );

  const availableAirports = useMemo(
    () => [...new Set(groups.map((group) => group.airport))],
    [groups],
  );

  const handleFetchFromSearch = useCallback(() => {
    if (searchQueryLocations.length === 0) return;
    setSearchText("");
    void runFetch(searchQueryLocations, displayCount);
  }, [displayCount, runFetch, searchQueryLocations]);

  const handleRefresh = useCallback(() => {
    const targets =
      activeLocations.length > 0 ? activeLocations : searchQueryLocations;
    if (targets.length === 0) return;
    void runFetch(targets, displayCount);
  }, [activeLocations, displayCount, runFetch, searchQueryLocations]);

  const handleConfigure = useCallback(
    (locations: string[], count: number) => {
      setSearchText("");
      void runFetch(locations, count);
    },
    [runFetch],
  );

  const handleFetchRecentAirport = useCallback(
    (airport: string) => {
      popToRoot();
      setSearchText("");
      void runFetch([airport], displayCount);
    },
    [displayCount, runFetch],
  );

  const showFetchActionItem =
    searchQueryLocations.length > 0 &&
    !arraysEqual(searchQueryLocations, activeLocations);

  return (
    <AtisList
      isLoading={isLoading}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      activeLocations={activeLocations}
      recentAirports={recentAirports}
      availableAirports={availableAirports}
      displayCount={displayCount}
      filteredGroups={filteredGroups}
      searchQueryLocations={searchQueryLocations}
      showFetchActionItem={showFetchActionItem}
      errorState={errorState}
      allFormattedExport={allFormattedExport}
      onFetchFromSearch={handleFetchFromSearch}
      onRefresh={handleRefresh}
      onConfigure={handleConfigure}
      onFetchRecentAirport={handleFetchRecentAirport}
    />
  );
}

function arraysEqual(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((item, index) => item === b[index]);
}

function isAuthenticationFailure(error: unknown): boolean {
  if (error instanceof SwimSessionExpiredError) return true;
  if (error instanceof SwimHttpError) {
    return (
      error.operation === "Login" ||
      error.status === 401 ||
      error.status === 403
    );
  }
  if (error instanceof TypeError && error.message.includes("session.")) {
    return true;
  }
  return false;
}

async function loadCachedSession(
  userId: string,
): Promise<SwimSession | undefined> {
  const raw = await LocalStorage.getItem<string>(STORAGE_KEYS.session);
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw) as StoredSession;
    if (
      parsed.userId === userId &&
      typeof parsed.session?.MSMSI === "string" &&
      parsed.session.MSMSI &&
      typeof parsed.session?.MSMAI === "string" &&
      parsed.session.MSMAI
    ) {
      return parsed.session;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

async function saveCachedSession(
  userId: string,
  session: SwimSession,
): Promise<void> {
  const payload: StoredSession = { userId, session };
  await LocalStorage.setItem(STORAGE_KEYS.session, JSON.stringify(payload));
}
