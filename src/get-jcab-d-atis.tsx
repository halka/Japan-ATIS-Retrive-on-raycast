import {
  Action,
  ActionPanel,
  Color,
  Form,
  Icon,
  Keyboard,
  LaunchProps,
  List,
  LocalStorage,
  Toast,
  getPreferenceValues,
  openExtensionPreferences,
  showToast,
  useNavigation,
} from "@raycast/api";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AirportAtisGroup,
  AtisMessage,
  clampDisplayCount,
  fetchAtisReports,
  normalizeLocations,
} from "./atis";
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
  const [displayCount, setDisplayCount] = useState<number>(initialDisplayCount);
  const [groups, setGroups] = useState<AirportAtisGroup[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorState, setErrorState] = useState<{
    title: string;
    message: string;
    isAuthError: boolean;
  } | null>(null);

  const initializedRef = useRef(false);
  const requestIdRef = useRef(0);

  const runFetch = useCallback(
    async (locations: string[], count: number) => {
      const requestId = ++requestIdRef.current;
      const userId = preferences.userId?.trim() ?? "";
      const password = preferences.password ?? "";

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

      if (locations.length === 0) {
        setGroups([]);
        setIsLoading(false);
        setErrorState(null);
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
      const [savedLocationsRaw, savedCountRaw] = await Promise.all([
        LocalStorage.getItem<string>(STORAGE_KEYS.lastLocations),
        LocalStorage.getItem<string>(STORAGE_KEYS.lastDisplayCount),
      ]);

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
          (msg) =>
            msg.rawText.toLowerCase().includes(query) ||
            (msg.informationCode?.toLowerCase().includes(query) ?? false) ||
            (msg.issueTimeGroup?.toLowerCase().includes(query) ?? false),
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

  const showFetchActionItem =
    searchQueryLocations.length > 0 &&
    !arraysEqual(searchQueryLocations, activeLocations);

  const emptyView = useMemo(() => {
    if (isLoading) {
      return {
        icon: Icon.Airplane,
        title: "Fetching ATIS…",
        description:
          activeLocations.length > 0
            ? `Authenticating with SWIM and retrieving ${activeLocations.join(", ")}`
            : "Connecting to SWIM Web API…",
      };
    }
    if (errorState) {
      return {
        icon: Icon.ExclamationMark,
        title: errorState.title,
        description: errorState.message,
      };
    }
    if (activeLocations.length === 0) {
      return {
        icon: Icon.Airplane,
        title: "Enter ICAO Airport Codes",
        description:
          "Type 4-letter ICAO codes above (e.g. RJTT, RJAA, RJCH) or open the request form.",
      };
    }
    return {
      icon: Icon.MagnifyingGlass,
      title: "No Matching ATIS Reports",
      description:
        "Try a different filter or enter new 4-letter ICAO codes to fetch.",
    };
  }, [activeLocations, errorState, isLoading]);

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={filteredGroups.length > 0}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      filtering={false}
      searchBarPlaceholder="Filter loaded reports or enter ICAO codes (e.g. RJTT, RJAA)…"
      actions={
        <ActionPanel>
          {searchQueryLocations.length > 0 && (
            <Action
              title={`Fetch ATIS for ${searchQueryLocations.join(", ")}`}
              icon={Icon.Download}
              onAction={handleFetchFromSearch}
            />
          )}
          <Action.Push
            title="Set Airports & Count…"
            icon={Icon.Pencil}
            shortcut={Keyboard.Shortcut.Common.New}
            target={
              <ConfigureRequestForm
                initialLocations={activeLocations.join(", ")}
                initialDisplayCount={displayCount}
                onSubmit={(locations, count) => {
                  setSearchText("");
                  void runFetch(locations, count);
                }}
              />
            }
          />
          {activeLocations.length > 0 && (
            <Action
              title="Refresh ATIS"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={handleRefresh}
            />
          )}
          <Action
            title="Open Extension Preferences"
            icon={Icon.Gear}
            onAction={openExtensionPreferences}
          />
        </ActionPanel>
      }
    >
      {showFetchActionItem && (
        <List.Section title="Fetch New Airports">
          <List.Item
            key={`fetch-${searchQueryLocations.join(",")}`}
            icon={Icon.MagnifyingGlass}
            title={`Fetch ATIS for ${searchQueryLocations.join(", ")}`}
            subtitle={`${displayCount} report${displayCount === 1 ? "" : "s"} per airport`}
            actions={
              <ActionPanel>
                <Action
                  title={`Fetch ATIS for ${searchQueryLocations.join(", ")}`}
                  icon={Icon.Download}
                  onAction={handleFetchFromSearch}
                />
                <Action
                  title="Open Extension Preferences"
                  icon={Icon.Gear}
                  onAction={openExtensionPreferences}
                />
              </ActionPanel>
            }
          />
        </List.Section>
      )}

      {filteredGroups.length === 0 ? (
        <List.EmptyView
          icon={emptyView.icon}
          title={emptyView.title}
          description={emptyView.description}
          actions={
            <ActionPanel>
              {searchQueryLocations.length > 0 && (
                <Action
                  title={`Fetch ATIS for ${searchQueryLocations.join(", ")}`}
                  icon={Icon.Download}
                  onAction={handleFetchFromSearch}
                />
              )}
              {errorState?.isAuthError && (
                <Action
                  title="Open Extension Preferences"
                  icon={Icon.Gear}
                  onAction={openExtensionPreferences}
                />
              )}
              <Action.Push
                title="Set Airports & Count…"
                icon={Icon.Pencil}
                shortcut={Keyboard.Shortcut.Common.New}
                target={
                  <ConfigureRequestForm
                    initialLocations={activeLocations.join(", ")}
                    initialDisplayCount={displayCount}
                    onSubmit={(locations, count) => {
                      setSearchText("");
                      void runFetch(locations, count);
                    }}
                  />
                }
              />
              {activeLocations.length > 0 && (
                <Action
                  title="Refresh ATIS"
                  icon={Icon.ArrowClockwise}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                  onAction={handleRefresh}
                />
              )}
              <Action
                title="Open Extension Preferences"
                icon={Icon.Gear}
                onAction={openExtensionPreferences}
              />
            </ActionPanel>
          }
        />
      ) : (
        filteredGroups.map((group) => (
          <List.Section
            key={group.airport}
            title={group.airport}
            subtitle={sectionSubtitle(group)}
          >
            {group.status === "ok" ? (
              group.messages.map((message, index) => (
                <List.Item
                  key={message.id}
                  icon={itemIcon(message, index)}
                  title={itemTitle(message)}
                  subtitle={message.issueTimeGroup ?? undefined}
                  accessories={itemAccessories(message, index)}
                  detail={
                    <List.Item.Detail
                      markdown={`### ${message.airport} — ${itemTitle(message)}\n\n\`\`\`\n${message.rawText}\n\`\`\``}
                      metadata={
                        <List.Item.Detail.Metadata>
                          <List.Item.Detail.Metadata.TagList title="Status">
                            {message.isClosed ? (
                              <List.Item.Detail.Metadata.TagList.Item
                                text="CLOSE"
                                color={Color.Red}
                              />
                            ) : (
                              <List.Item.Detail.Metadata.TagList.Item
                                text={
                                  message.informationCode
                                    ? `Info ${message.informationCode}`
                                    : "ATIS"
                                }
                                color={index === 0 ? Color.Green : Color.Blue}
                              />
                            )}
                          </List.Item.Detail.Metadata.TagList>
                          <List.Item.Detail.Metadata.Label
                            title="Issue Time"
                            text={formatIssueTime(message)}
                          />
                        </List.Item.Detail.Metadata>
                      }
                    />
                  }
                  actions={
                    <ActionPanel>
                      <ActionPanel.Section>
                        <Action.CopyToClipboard
                          title="Copy ATIS Text"
                          content={message.rawText}
                        />
                        <Action.CopyToClipboard
                          title={`Copy All ${group.airport} Reports`}
                          content={group.messages
                            .map((m) => m.rawText)
                            .join("\n\n---\n\n")}
                          shortcut={Keyboard.Shortcut.Common.Copy}
                        />
                        {allFormattedExport && (
                          <Action.CopyToClipboard
                            title="Copy All Fetched Reports"
                            content={allFormattedExport}
                          />
                        )}
                      </ActionPanel.Section>
                      <ActionPanel.Section>
                        {searchQueryLocations.length > 0 && (
                          <Action
                            title={`Fetch ATIS for ${searchQueryLocations.join(", ")}`}
                            icon={Icon.Download}
                            onAction={handleFetchFromSearch}
                          />
                        )}
                        <Action
                          title="Refresh ATIS"
                          icon={Icon.ArrowClockwise}
                          shortcut={Keyboard.Shortcut.Common.Refresh}
                          onAction={handleRefresh}
                        />
                        <Action.Push
                          title="Set Airports & Count…"
                          icon={Icon.Pencil}
                          shortcut={Keyboard.Shortcut.Common.New}
                          target={
                            <ConfigureRequestForm
                              initialLocations={activeLocations.join(", ")}
                              initialDisplayCount={displayCount}
                              onSubmit={(locations, count) => {
                                setSearchText("");
                                void runFetch(locations, count);
                              }}
                            />
                          }
                        />
                      </ActionPanel.Section>
                      <ActionPanel.Section>
                        <Action
                          title="Open Extension Preferences"
                          icon={Icon.Gear}
                          onAction={openExtensionPreferences}
                        />
                      </ActionPanel.Section>
                    </ActionPanel>
                  }
                />
              ))
            ) : (
              <List.Item
                key={`${group.airport}-${group.status}`}
                icon={
                  group.status === "error"
                    ? { source: Icon.XMarkCircle, tintColor: Color.Red }
                    : { source: Icon.Info, tintColor: Color.Orange }
                }
                title={
                  group.status === "unknown_airport"
                    ? "Unknown Airport"
                    : group.status === "error"
                      ? "Request Error"
                      : "No ATIS Available"
                }
                subtitle={group.statusMessage}
                detail={
                  <List.Item.Detail
                    markdown={`### ${group.airport}\n\n${group.statusMessage ?? "No data returned by SWIM."}`}
                  />
                }
                actions={
                  <ActionPanel>
                    <Action
                      title="Refresh ATIS"
                      icon={Icon.ArrowClockwise}
                      shortcut={Keyboard.Shortcut.Common.Refresh}
                      onAction={handleRefresh}
                    />
                    <Action.Push
                      title="Set Airports & Count…"
                      icon={Icon.Pencil}
                      shortcut={Keyboard.Shortcut.Common.New}
                      target={
                        <ConfigureRequestForm
                          initialLocations={activeLocations.join(", ")}
                          initialDisplayCount={displayCount}
                          onSubmit={(locations, count) => {
                            setSearchText("");
                            void runFetch(locations, count);
                          }}
                        />
                      }
                    />
                    <Action
                      title="Open Extension Preferences"
                      icon={Icon.Gear}
                      onAction={openExtensionPreferences}
                    />
                  </ActionPanel>
                }
              />
            )}
          </List.Section>
        ))
      )}
    </List>
  );
}

interface ConfigureRequestFormProps {
  initialLocations: string;
  initialDisplayCount: number;
  onSubmit: (locations: string[], displayCount: number) => void;
}

function ConfigureRequestForm({
  initialLocations,
  initialDisplayCount,
  onSubmit,
}: ConfigureRequestFormProps) {
  const { pop } = useNavigation();
  const [locationsText, setLocationsText] = useState(initialLocations);
  const [displayCountText, setDisplayCountText] = useState(
    String(initialDisplayCount),
  );
  const [locationsError, setLocationsError] = useState<string | undefined>();
  const [countError, setCountError] = useState<string | undefined>();

  function handleSubmit() {
    const locations = normalizeLocations(locationsText);
    if (locations.length === 0) {
      setLocationsError(
        "Enter at least one 4-letter ICAO code (e.g. RJTT, RJAA).",
      );
      return;
    }

    const parsedCount = Number.parseInt(displayCountText.trim(), 10);
    if (!Number.isInteger(parsedCount) || parsedCount < 1 || parsedCount > 50) {
      setCountError("Enter an integer from 1 to 50.");
      return;
    }

    pop();
    onSubmit(locations, parsedCount);
  }

  return (
    <Form
      navigationTitle="Fetch SWIM ATIS"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Fetch ATIS"
            icon={Icon.Download}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="locations"
        title="ICAO Airports"
        placeholder="RJTT, RJAA, RJCH"
        info="Separate multiple 4-letter ICAO codes with commas or spaces."
        value={locationsText}
        error={locationsError}
        onChange={(value) => {
          setLocationsText(value);
          if (locationsError) setLocationsError(undefined);
        }}
      />
      <Form.TextField
        id="displayCount"
        title="Reports per Airport"
        placeholder="5"
        info="Number of ATIS reports per airport (1-50)."
        value={displayCountText}
        error={countError}
        onChange={(value) => {
          setDisplayCountText(value);
          if (countError) setCountError(undefined);
        }}
      />
    </Form>
  );
}

function sectionSubtitle(group: AirportAtisGroup): string {
  if (group.status !== "ok") {
    return group.status === "unknown_airport" ? "Unknown code" : "No ATIS";
  }
  const latest = group.messages[0];
  const countLabel = `${group.messages.length} report${group.messages.length === 1 ? "" : "s"}`;
  if (!latest) return countLabel;
  if (latest.isClosed) return `CLOSE • ${countLabel}`;
  if (latest.informationCode && latest.informationCode !== "🚫") {
    return `Info ${latest.informationCode} • ${countLabel}`;
  }
  return countLabel;
}

function itemTitle(message: AtisMessage): string {
  if (message.isClosed) return "CLOSE";
  if (message.informationCode) return `Info ${message.informationCode}`;
  return "ATIS";
}

function formatIssueTime(message: AtisMessage): string {
  const utc = message.issueTimeGroup;
  const local = message.issuedAtIso
    ? new Date(message.issuedAtIso).toLocaleString()
    : null;
  if (utc && local) return `${utc} (${local})`;
  return utc ?? local ?? "Unavailable";
}

function itemIcon(
  message: AtisMessage,
  index: number,
): List.Item.Props["icon"] {
  if (message.isClosed) {
    return { source: Icon.XMarkCircle, tintColor: Color.Red };
  }
  if (index === 0) {
    return { source: Icon.CheckCircle, tintColor: Color.Green };
  }
  return { source: Icon.Document, tintColor: Color.SecondaryText };
}

function itemAccessories(
  message: AtisMessage,
  index: number,
): List.Item.Accessory[] {
  const accessories: List.Item.Accessory[] = [];
  if (message.isClosed) {
    accessories.push({ tag: { value: "CLOSE", color: Color.Red } });
  } else if (index === 0) {
    accessories.push({ tag: { value: "Latest", color: Color.Green } });
  }
  if (message.issuedAtIso) {
    accessories.push({
      date: new Date(message.issuedAtIso),
      tooltip: `Issued: ${new Date(message.issuedAtIso).toUTCString()}`,
    });
  }
  return accessories;
}

function formatAllGroupsForClipboard(groups: AirportAtisGroup[]): string {
  return groups
    .filter((group) => group.messages.length > 0)
    .map(
      (group) =>
        `=== ${group.airport} ===\n\n${group.messages.map((m) => m.rawText).join("\n\n---\n\n")}`,
    )
    .join("\n\n");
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
