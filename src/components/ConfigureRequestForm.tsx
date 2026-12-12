import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { useState } from "react";
import { normalizeLocations } from "../atis";

export interface ConfigureRequestFormProps {
  initialLocations: string;
  initialDisplayCount: number;
  onSubmit: (locations: string[], displayCount: number) => void;
}

export function ConfigureRequestForm({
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
