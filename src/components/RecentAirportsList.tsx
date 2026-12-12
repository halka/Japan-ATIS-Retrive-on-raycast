import { Action, ActionPanel, Icon, List } from "@raycast/api";

interface RecentAirportsListProps {
  airports: string[];
  onFetchAirport: (airport: string) => void;
}

export function RecentAirportsList({
  airports,
  onFetchAirport,
}: RecentAirportsListProps) {
  return (
    <List navigationTitle="Recent Airports">
      {airports.length === 0 ? (
        <List.EmptyView
          icon={Icon.Clock}
          title="No Recent Airports"
          description="Airports you fetch will appear here for quick retrieval."
        />
      ) : (
        airports.map((airport) => (
          <List.Item
            key={airport}
            icon={Icon.Airplane}
            title={airport}
            actions={
              <ActionPanel>
                <Action
                  title={`Fetch ATIS for ${airport}`}
                  icon={Icon.Download}
                  onAction={() => onFetchAirport(airport)}
                />
                <Action.CopyToClipboard
                  title="Copy Airport Code"
                  content={airport}
                />
              </ActionPanel>
            }
          />
        ))
      )}
    </List>
  );
}
