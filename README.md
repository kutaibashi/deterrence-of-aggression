# «ردع العدوان»

A 3D war-room map of the Deterrence of Aggression offensive, 27 November to 8 December 2024: twelve days,
step by step, on a table of miniatures. Live at
[kutaibashikhani.com/deterrence-of-aggression/](https://kutaibashikhani.com/deterrence-of-aggression/).

## What is here

- `diorama/`: the page (React, three.js). How it works, how to build it and the full credits:
  [diorama/README.md](diorama/README.md).
- `pipeline/`: turns the authored story (`pipeline/content/`) and the source data into the page's data
  (`npm run diorama`), with tests (`npm test`).
- `trailer/`: the trailer (Remotion, Blender).
- `research/`, `docs/`: research notes, plans and designs.

## Licence

| What | Licence |
|---|---|
| Code | [Apache License 2.0](LICENSE) |
| Data and text (the story, control data, Arabic copy, research notes) | [CC BY-SA 4.0](LICENSE-DATA) |
| Own media (miniatures, room, renders made in Blender) | [CC BY 4.0](LICENSE-DATA) |
| Third-party data, scans, sounds and fonts | their own licences, listed in [LICENSE-DATA](LICENSE-DATA) and [NOTICE](NOTICE) |

The control data derives from the Wikipedia overview-map module, which is CC BY-SA 4.0, so the data stays
share-alike.

## Credit and citation

Keep this credit line in any copy, fork or derived work, with a link where the medium allows:

> «ردع العدوان» by Kutaiba Shikhani, https://kutaibashikhani.com/deterrence-of-aggression/

For academic use, cite it as in [CITATION.cff](CITATION.cff). Third-party credits are in [NOTICE](NOTICE).
