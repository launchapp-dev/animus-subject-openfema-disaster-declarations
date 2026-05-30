# animus-subject-openfema-disaster-declarations

OpenFEMA disaster declarations subject backend plugin for Animus.

This plugin reads FEMA's public OpenFEMA Disaster Declarations Summaries v2 API and exposes each declaration row as an `openfema.disaster_declaration` subject. It defaults to the most recently declared disasters first.

## Install

```sh
animus plugin install launchapp-dev/animus-subject-openfema-disaster-declarations
```

## Use

```sh
animus subject list --kind openfema.disaster_declaration --limit 5 --json
```

```sh
animus subject get --kind openfema.disaster_declaration --id openfema.disaster_declaration:18b3da97-0da2-4aac-b1b0-d94279e1c111 --json
```

## Configuration

- `OPENFEMA_DISASTER_DECLARATIONS_API_URL`: optional OpenFEMA API URL. Defaults to `https://www.fema.gov/api/open/v2/DisasterDeclarationsSummaries`.
- `OPENFEMA_DISASTER_DECLARATIONS_STATE`: optional state or territory code filter, for example `CA`.
- `OPENFEMA_DISASTER_DECLARATIONS_TYPE`: optional declaration type filter, for example `DR`, `EM`, or `FM`.
- `OPENFEMA_DISASTER_DECLARATIONS_INCIDENT_TYPE`: optional incident type filter, for example `Flood` or `Fire`.
- `OPENFEMA_DISASTER_DECLARATIONS_FY`: optional fiscal year declared filter.
- `OPENFEMA_DISASTER_DECLARATIONS_DECLARED_SINCE`: optional `declarationDate` lower bound used in an OData filter.
- `OPENFEMA_DISASTER_DECLARATIONS_DECLARED_BEFORE`: optional `declarationDate` upper bound used in an OData filter.
- `OPENFEMA_DISASTER_DECLARATIONS_LOCAL_QUERY`: optional local text query applied to declaration rows after fetch.
- `OPENFEMA_DISASTER_DECLARATIONS_LIMIT`: optional maximum declaration row count from 1 to 100. Defaults to 20.

## Source

- OpenFEMA API documentation: https://www.fema.gov/about/openfema/api
- Disaster Declarations Summaries v2 dataset: https://www.fema.gov/openfema-data-page/disaster-declarations-summaries-v2
- OpenFEMA API endpoint: https://www.fema.gov/api/open/v2/DisasterDeclarationsSummaries
