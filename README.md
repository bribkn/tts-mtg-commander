# MTG Simple

A lightweight web app for building and managing Magic: The Gathering Commander decks, with a workflow focused on **Tabletop Simulator (TTS)**. This simplified project focuses on standard deck-building and TTS support; it does not include project-specific rules or modes from the original project.

## Features

- Create, edit, duplicate, favorite, search, filter, and sort multiple decks.
- Browse decks in grid or list view; filter by color identity and completion status.
- Search for cards with Scryfall, swap card printings, and manage card quantities, commanders, tokens, and a side deck.
- Import decks from Moxfield, Archidekt, plain-text lists, or Tabletop Simulator JSON files. Multiple TTS JSON files can also be imported from the dashboard.
- Get land suggestions, EDHREC recommendations, and Commander Spellbook combo results.
- Test sample opening hands and work with two decks side by side.
- Export a TTS-compatible JSON object or a plain-text decklist.
- Save data in browser storage or to a local folder. The app also supports cardback images and favorite card art.

## Run locally

Install Node.js and npm, then run:

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Save decks to Tabletop Simulator

On first launch, choose **Local Folder** to save deck files on your computer. In the folder picker, select the TTS **Saved Objects** directory. On Windows, the default path is:

```text
C:\Users\{user}\Documents\My Games\Tabletop Simulator\Saves\Saved Objects
```

Replace `{user}` with your Windows account name. The app writes deck JSON files and cover images to the selected folder; decks can then be loaded from **Objects > Saved Objects** in Tabletop Simulator.

Local-folder access requires a browser that supports the File System Access API, such as desktop Chrome or Edge. You can instead choose **Browser Storage**; that keeps your decks in the browser and does not place them in the TTS folder.

## Acknowledgments and trademarks

Thanks to **Berserk Games** for Tabletop Simulator, and to **Scryfall**, **EDHREC**, **Commander Spellbook**, **Moxfield**, and **Archidekt** for the card data and deck-building services this app uses.

MTG Simple is an independent project and is not affiliated with or endorsed by Berserk Games, Wizards of the Coast, or the services listed above. Magic: The Gathering and Tabletop Simulator are trademarks of their respective owners.

## Build

```bash
npm run build
```
