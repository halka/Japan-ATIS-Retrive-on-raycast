import {
  Action,
  ActionPanel,
  Color,
  Icon,
  Keyboard,
  List,
  openExtensionPreferences,
} from "@raycast/api";
import { useEffect, useMemo, useState } from "react";
import { groupAtisByAirport } from "../atis";
import type { AirportAtisGroup } from "../atis";
import { ConfigureRequestForm } from "./ConfigureRequestForm";
import { RecentAirportsList } from "./RecentAirportsList";
import {
  formatAtisDetailMarkdown,
  formatAtisStatusMarkdown,
  itemAccessories,
  itemIcon,
  itemSubtitle,
  itemTitle,
  sectionSubtitle,
} from "./atisPresentation";

const PREVIOUS_AIRPORT_SHORTCUT: Keyboard.Shortcut = {
  modifiers: ["cmd"],
  key: "p",
};
const NEXT_AIRPORT_SHORTCUT: Keyboard.Shortcut = {
  modifiers: ["cmd"],
  key: "n",
};
const ALL_AIRPORTS_SHORTCUT: Keyboard.Shortcut = {
  modifiers: ["cmd", "opt"],
  key: "0",
};

export interface AtisListErrorState {
  title: string;
  message: string;
  isAuthError: boolean;
}

interface AtisListProps {
  isLoading: boolean;
  searchText: string;
  onSearchTextChange: (value: string) => void;
  activeLocations: string[];
  displayCount: number;
  filteredGroups: AirportAtisGroup[];
  searchQueryLocations: string[];
  showFetchActionItem: boolean;
  errorState: AtisListErrorState | null;
  allFormattedExport: string;
  onFetchFromSearch: () => void;
  onRefresh: () => void;
  onConfigure: (locations: string[], count: number) => void;
  recentAirports: string[];
  onFetchRecentAirport: (airport: string) => void;
  availableAirports: string[];
}

export function AtisList({
  isLoading,
  searchText,
  onSearchTextChange,
  activeLocations,
  displayCount,
  filteredGroups,
  searchQueryLocations,
  showFetchActionItem,
  errorState,
  allFormattedExport,
  onFetchFromSearch,
  onRefresh,
  onConfigure,
  recentAirports,
  onFetchRecentAirport,
  availableAirports,
}: AtisListProps) {
  const [selectedAirport, setSelectedAirport] = useState("all");
  const airportGroups = useMemo(
    () => groupAtisByAirport(filteredGroups),
    [filteredGroups],
  );
  const visibleGroups = useMemo(
    () =>
      selectedAirport === "all"
        ? airportGroups
        : airportGroups.filter((group) => group.airport === selectedAirport),
    [airportGroups, selectedAirport],
  );

  useEffect(() => {
    if (
      selectedAirport !== "all" &&
      !availableAirports.includes(selectedAirport)
    ) {
      setSelectedAirport("all");
    }
  }, [availableAirports, selectedAirport]);

  const recentAirportsAction = () => (
    <Action.Push
      title="Recent Airports…"
      icon={Icon.Clock}
      target={
        <RecentAirportsList
          airports={recentAirports}
          onFetchAirport={onFetchRecentAirport}
        />
      }
    />
  );

  const selectAdjacentAirport = (direction: -1 | 1) => {
    const airports = ["all", ...availableAirports];
    const currentIndex = Math.max(0, airports.indexOf(selectedAirport));
    const nextIndex =
      (currentIndex + direction + airports.length) % airports.length;
    setSelectedAirport(airports[nextIndex]);
  };

  const airportSelectionActions = () => (
    <ActionPanel.Section title="Airport Selection">
      <Action
        title="Previous Airport"
        icon={Icon.ArrowLeft}
        shortcut={PREVIOUS_AIRPORT_SHORTCUT}
        onAction={() => selectAdjacentAirport(-1)}
      />
      <Action
        title="Next Airport"
        icon={Icon.ArrowRight}
        shortcut={NEXT_AIRPORT_SHORTCUT}
        onAction={() => selectAdjacentAirport(1)}
      />
      <Action
        title="Show All Airports"
        icon={Icon.List}
        shortcut={ALL_AIRPORTS_SHORTCUT}
        onAction={() => setSelectedAirport("all")}
      />
    </ActionPanel.Section>
  );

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
          "Type 4-letter ICAO codes separated by spaces or commas (e.g. RJTT RJAA RJCH), or open the request form.",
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
      navigationTitle={
        selectedAirport === "all" ? "SWIM ATIS" : `${selectedAirport} ATIS`
      }
      isLoading={isLoading}
      isShowingDetail={visibleGroups.length > 0}
      searchText={searchText}
      onSearchTextChange={onSearchTextChange}
      filtering={false}
      searchBarPlaceholder="Filter reports or enter ICAO codes (e.g. RJTT RJAA)…"
      searchBarAccessory={
        <List.Dropdown
          tooltip="Filter ATIS by airport"
          value={selectedAirport}
          onChange={setSelectedAirport}
        >
          <List.Dropdown.Item title="All Airports" value="all" />
          {availableAirports.map((airport) => (
            <List.Dropdown.Item key={airport} title={airport} value={airport} />
          ))}
        </List.Dropdown>
      }
      actions={
        <ActionPanel>
          {searchQueryLocations.length > 0 && (
            <Action
              title={`Fetch ATIS for ${searchQueryLocations.join(", ")}`}
              icon={Icon.Download}
              onAction={onFetchFromSearch}
            />
          )}
          <Action.Push
            title="Set Airports & Count…"
            icon={Icon.Pencil}
            shortcut={Keyboard.Shortcut.Common.Edit}
            target={
              <ConfigureRequestForm
                initialLocations={activeLocations.join(", ")}
                initialDisplayCount={displayCount}
                onSubmit={onConfigure}
              />
            }
          />
          {recentAirportsAction()}
          {activeLocations.length > 0 && (
            <Action
              title="Refresh ATIS"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={onRefresh}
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
                {airportSelectionActions()}
                <Action
                  title={`Fetch ATIS for ${searchQueryLocations.join(", ")}`}
                  icon={Icon.Download}
                  onAction={onFetchFromSearch}
                />
                {recentAirportsAction()}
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

      {visibleGroups.length === 0 ? (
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
                  onAction={onFetchFromSearch}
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
                shortcut={Keyboard.Shortcut.Common.Edit}
                target={
                  <ConfigureRequestForm
                    initialLocations={activeLocations.join(", ")}
                    initialDisplayCount={displayCount}
                    onSubmit={onConfigure}
                  />
                }
              />
              {recentAirportsAction()}
              {activeLocations.length > 0 && (
                <Action
                  title="Refresh ATIS"
                  icon={Icon.ArrowClockwise}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                  onAction={onRefresh}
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
        visibleGroups.map((group) => (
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
                  subtitle={itemSubtitle(message)}
                  accessories={itemAccessories(message, index)}
                  detail={
                    <List.Item.Detail
                      markdown={formatAtisDetailMarkdown(message)}
                    />
                  }
                  actions={
                    <ActionPanel>
                      {airportSelectionActions()}
                      <ActionPanel.Section>
                        <Action.CopyToClipboard
                          title="Copy ATIS Text"
                          content={message.rawText}
                        />
                        <Action.CopyToClipboard
                          title={`Copy All ${group.airport} Reports`}
                          content={group.messages
                            .map((item) => item.rawText)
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
                            onAction={onFetchFromSearch}
                          />
                        )}
                        <Action
                          title="Refresh ATIS"
                          icon={Icon.ArrowClockwise}
                          shortcut={Keyboard.Shortcut.Common.Refresh}
                          onAction={onRefresh}
                        />
                        <Action.Push
                          title="Set Airports & Count…"
                          icon={Icon.Pencil}
                          shortcut={Keyboard.Shortcut.Common.Edit}
                          target={
                            <ConfigureRequestForm
                              initialLocations={activeLocations.join(", ")}
                              initialDisplayCount={displayCount}
                              onSubmit={onConfigure}
                            />
                          }
                        />
                        {recentAirportsAction()}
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
                    markdown={formatAtisStatusMarkdown(
                      group.airport,
                      group.statusMessage ?? "No data returned by SWIM.",
                    )}
                  />
                }
                actions={
                  <ActionPanel>
                    {airportSelectionActions()}
                    <Action
                      title="Refresh ATIS"
                      icon={Icon.ArrowClockwise}
                      shortcut={Keyboard.Shortcut.Common.Refresh}
                      onAction={onRefresh}
                    />
                    <Action.Push
                      title="Set Airports & Count…"
                      icon={Icon.Pencil}
                      shortcut={Keyboard.Shortcut.Common.Edit}
                      target={
                        <ConfigureRequestForm
                          initialLocations={activeLocations.join(", ")}
                          initialDisplayCount={displayCount}
                          onSubmit={onConfigure}
                        />
                      }
                    />
                    {recentAirportsAction()}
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
