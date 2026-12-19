"use client";

import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import Image from "next/image";
import { Plus, Layers, Copy, Trash2, ShieldAlert, ArrowRight, Columns, Download, Loader2, Settings, FolderOpen, Search, X, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { SavedDeck, useDeck } from "@/lib/deck-store";
import { getManaSymbolUrl, isGameChangerCard } from "@/lib/scryfall";
import { downloadJSON, generateTTSExport } from "@/lib/tts-export";
import { parseLegacyTTSFile } from "@/lib/import";
import { storageManager } from "@/lib/storage/manager";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { CircleAlert, CheckCircle2, Grid2X2, List, Pin, Star } from "lucide-react";

const DECK_COLORS = [
    { code: "W", label: "White", className: "text-amber-100 border-amber-100/40" },
    { code: "U", label: "Blue", className: "text-sky-400 border-sky-400/40" },
    { code: "B", label: "Black", className: "text-zinc-300 border-zinc-300/40" },
    { code: "R", label: "Red", className: "text-red-400 border-red-400/40" },
    { code: "G", label: "Green", className: "text-emerald-400 border-emerald-400/40" },
];

interface DeckDashboardProps {
    onOpenSplit?: (deckId: string) => void;
}

type DeckStatusFilter = "all" | "favorite" | "incomplete";
type DeckSortMode = "recent" | "alpha" | "cards";

export function DeckDashboard({ onOpenSplit }: DeckDashboardProps = {}) {
    const { decks, dispatch, storagePreference, setStoragePreference, storageLoading, isFolderAuthorized, requestFolderPermission } = useDeck();
    const [deletingId, setDeletingId] = useState<string | null>(null);
    const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
    const [createDeckName, setCreateDeckName] = useState("");
    const [copyFromDeckId, setCopyFromDeckId] = useState<string | null>(null);
    const [copyDeckSearch, setCopyDeckSearch] = useState("");
    const [isCopyDeckListOpen, setIsCopyDeckListOpen] = useState(false);
    const [activeCopyDeckIndex, setActiveCopyDeckIndex] = useState(0);
    const [isCreatingDeck, setIsCreatingDeck] = useState(false);
    const [createDeckError, setCreateDeckError] = useState("");
    const [reconnecting, setReconnecting] = useState(false);
    const [searchTerm, setSearchTerm] = useState("");
    const [selectedColors, setSelectedColors] = useState<string[]>([]);
    const [statusFilter, setStatusFilter] = useState<DeckStatusFilter>("all");
    const [sortMode, setSortMode] = useState<DeckSortMode>("recent");
    const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
    const [isImportingDecks, setIsImportingDecks] = useState(false);
    const [importSummary, setImportSummary] = useState("");
    const [importHadErrors, setImportHadErrors] = useState(false);
    const [actionFeedback, setActionFeedback] = useState("");
    const [actionFeedbackIsError, setActionFeedbackIsError] = useState(false);
    const [favoritingDeckId, setFavoritingDeckId] = useState<string | null>(null);
    const [exportingDeckId, setExportingDeckId] = useState<string | null>(null);
    const multiImportInput = useRef<HTMLInputElement>(null);

    async function handleMultiImport(event: ChangeEvent<HTMLInputElement>) {
        const input = event.currentTarget;
        const files = Array.from(input.files ?? []);
        if (files.length === 0) return;

        setIsImportingDecks(true);
        setImportSummary("");
        setImportHadErrors(false);
        let importedCount = 0;
        const errors: string[] = [];
        const usedNames = new Set(
            decks.map((deck) => deck.deckName.replace(/[^a-zA-Z0-9\s_-]/g, "").trim().toLowerCase())
        );

        for (const [index, file] of files.entries()) {
            try {
                const requestedName = file.name.replace(/\.json$/i, "").trim() || "Imported Deck";
                let baseName = requestedName;
                let suffix = 2;
                while (usedNames.has(baseName.replace(/[^a-zA-Z0-9\s_-]/g, "").trim().toLowerCase())) {
                    baseName = `${requestedName} (${suffix})`;
                    suffix += 1;
                }
                usedNames.add(baseName.replace(/[^a-zA-Z0-9\s_-]/g, "").trim().toLowerCase());
                const deck = await parseLegacyTTSFile(await file.text(), baseName);
                if (deck.cards.length === 0 && (deck.sidedeck?.length ?? 0) === 0) {
                    throw new Error("No deck or sidedeck cards found.");
                }
                deck.id = `deck-import-${Date.now()}-${index}`;
                await dispatch({ type: "IMPORT_DECK", deck });
                importedCount += 1;
            } catch (error) {
                errors.push(`${file.name}: ${error instanceof Error ? error.message : "Import failed."}`);
            }
        }

        setImportHadErrors(errors.length > 0);
        setImportSummary([
            importedCount > 0 ? `Imported ${importedCount} deck${importedCount === 1 ? "" : "s"}.` : "",
            ...errors,
        ].filter(Boolean).join(" "));
        setIsImportingDecks(false);
        input.value = "";
    }

    async function handleToggleFavorite(deck: SavedDeck) {
        if (favoritingDeckId) return;
        setActionFeedback("");
        setActionFeedbackIsError(false);
        setFavoritingDeckId(deck.id);
        try {
            if (deck.needsFullLoad) {
                const adapter = storageManager.getAdapter();
                if (!adapter?.loadFullDeck) {
                    throw new Error(`Could not load "${deck.deckName}" to update its favorite status.`);
                }
                const fullyLoadedDeck = await adapter.loadFullDeck(deck);
                if (!fullyLoadedDeck || fullyLoadedDeck.needsFullLoad) {
                    throw new Error(`Could not load "${deck.deckName}" to update its favorite status.`);
                }
                await dispatch({ type: "UPDATE_LOADED_DECK", deck: fullyLoadedDeck });
            }
            await dispatch({ type: "TOGGLE_DECK_FAVORITE", deckId: deck.id });
        } catch (error) {
            setActionFeedback(error instanceof Error ? error.message : "Could not update favorite status.");
            setActionFeedbackIsError(true);
        } finally {
            setFavoritingDeckId(null);
        }
    }

    async function handleQuickExport(deck: SavedDeck) {
        if (deck.cards.length === 0 || exportingDeckId) return;
        setActionFeedback("");
        setActionFeedbackIsError(false);
        setExportingDeckId(deck.id);
        try {
            const result = await generateTTSExport(
                deck.cards,
                deck.customCardbackUrl,
                deck.tokens || [],
                deck.isSideDeckEnabled ? deck.sidedeck || [] : []
            );
            const fileName = deck.deckName.replace(/[^a-zA-Z0-9\s_-]/g, "").trim() || "commander-deck";
            downloadJSON(result.json, `${fileName}.json`);
            setActionFeedback(`Exported "${deck.deckName}" to Tabletop Simulator JSON.`);
        } catch (error) {
            setActionFeedback(error instanceof Error ? error.message : `Could not export "${deck.deckName}".`);
            setActionFeedbackIsError(true);
        } finally {
            setExportingDeckId(null);
        }
    }

    function getDeckColorIdentity(deck: SavedDeck): Set<string> | null {
        if (deck.needsFullLoad) return null;
        const commanders = deck.cards.filter((card) => card.isCommander || card.isSecondaryCommander);
        const sourceCards = commanders.length > 0 ? commanders : deck.cards;
        if (sourceCards.some((card) => !Array.isArray(card.scryfallData?.color_identity))) return null;
        return new Set(sourceCards.flatMap((card) => card.scryfallData.color_identity));
    }

    function getDeckArt(deck: SavedDeck): string {
        const cover = deck.coverCardId
            ? deck.cards.find((card) => card.scryfallId === deck.coverCardId)
            : undefined;
        const commander = deck.cards.find((card) => card.isCommander || card.isSecondaryCommander);
        const artworkCard = cover ?? commander;

        if (artworkCard?.scryfallData) {
            const { scryfallData, scryfallId } = artworkCard;
            const artCrop = scryfallData.image_uris?.art_crop ??
                scryfallData.card_faces?.find((face) => face.image_uris?.art_crop)?.image_uris?.art_crop;
            const isCustomHost = /(?:catbox\.moe|pixeldrain\.com|ufs\.sh|utfs\.io)/i.test(artCrop ?? "");
            const isVideo = /\.webm(?:$|\?)/i.test(artCrop ?? "");

            if (artCrop && !isCustomHost && !isVideo) return artCrop;

            if (/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(scryfallId)) {
                return `https://cards.scryfall.io/art_crop/front/${scryfallId[0]}/${scryfallId[1]}/${scryfallId}.jpg`;
            }

            const normalImage = scryfallData.image_uris?.normal ??
                scryfallData.card_faces?.find((face) => face.image_uris?.normal)?.image_uris?.normal;
            if (normalImage) return normalImage;
        }

        return "https://i.pinimg.com/736x/7e/be/a3/7ebea35ad91c8ee201b0647a7c0d816b.jpg";
    }

    // Helper to get commander name
    function getCommanderName(deck: SavedDeck): string {
        const commander = deck.cards.find((c) => c.isCommander || c.isSecondaryCommander);
        return commander ? commander.name : "No Commander";
    }

    function handleOpenCreateModal() {
        setCreateDeckName("");
        setCopyFromDeckId(null);
        setCopyDeckSearch("");
        setIsCopyDeckListOpen(false);
        setActiveCopyDeckIndex(0);
        setCreateDeckError("");
        setIsCreateModalOpen(true);
    }

    async function handleCreateDeck(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setCreateDeckError("");
        setIsCreatingDeck(true);

        try {
            const name = createDeckName.trim() || "New Deck";
            if (copyFromDeckId) {
                const sourceDeck = decks.find((deck) => deck.id === copyFromDeckId);
                if (!sourceDeck) {
                    throw new Error("The selected deck is no longer available.");
                }

                if (sourceDeck.needsFullLoad) {
                    const adapter = storageManager.getAdapter();
                    if (!adapter?.loadFullDeck) {
                        throw new Error(`Could not load "${sourceDeck.deckName}" to make a copy.`);
                    }
                    const fullyLoadedDeck = await adapter.loadFullDeck(sourceDeck);
                    if (!fullyLoadedDeck || fullyLoadedDeck.needsFullLoad) {
                        throw new Error(`Could not load "${sourceDeck.deckName}" to make a copy.`);
                    }
                    await dispatch({ type: "UPDATE_LOADED_DECK", deck: fullyLoadedDeck });
                }

                await dispatch({
                    type: "DUPLICATE_DECK",
                    deckId: copyFromDeckId,
                    newDeckId: `deck-${Date.now()}`,
                    newDeckName: name,
                });
            } else {
                await dispatch({
                    type: "CREATE_DECK",
                    id: `deck-${Date.now()}`,
                    name,
                });
            }

            setIsCreateModalOpen(false);
        } catch (error) {
            setCreateDeckError(error instanceof Error ? error.message : "Could not create the deck.");
        } finally {
            setIsCreatingDeck(false);
        }
    }

    function getDeckCardCount(deck: SavedDeck): number {
        return deck.cards.reduce((sum, card) => sum + card.quantity, 0);
    }

    function isDeckReady(deck: SavedDeck): boolean {
        return getDeckCardCount(deck) === 100 &&
            deck.cards.some((card) => card.isCommander || card.isSecondaryCommander);
    }

    // Helper to count game changers
    function countGameChangers(deck: SavedDeck): number {
        return deck.cards.filter((c) => isGameChangerCard(c.name)).reduce((sum, c) => sum + c.quantity, 0);
    }

    // Helper to count banned cards
    function countBannedCards(deck: SavedDeck): number {
        return deck.cards.filter((c) => c.scryfallData.legalities?.commander === "banned").reduce((sum, c) => sum + c.quantity, 0);
    }

    const favoriteCount = decks.filter((deck) => deck.isFavorite).length;
    const incompleteCount = decks.filter((deck) => getDeckCardCount(deck) < 100).length;
    const filteredDecks = decks.filter((deck) => {
        const query = searchTerm.trim().toLowerCase();
        const deckNameMatch = deck.deckName.toLowerCase().includes(query);
        const commanderName = getCommanderName(deck).toLowerCase();
        const commanderMatch = commanderName.includes(query);
        const tagMatch = (deck.tags || []).some((tag) => tag.toLowerCase().includes(query));
        const colorIdentity = getDeckColorIdentity(deck);
        const colorMatch = selectedColors.length === 0 ||
            (colorIdentity !== null && selectedColors.every((color) => colorIdentity.has(color)));
        const matchesSearch = !query || deckNameMatch || commanderMatch || tagMatch;
        const matchesStatus =
            statusFilter === "all" ||
            (statusFilter === "favorite" && deck.isFavorite) ||
            (statusFilter === "incomplete" && getDeckCardCount(deck) < 100);
        return matchesSearch && colorMatch && matchesStatus;
    });
    const deckOrder = new Map(decks.map((deck, index) => [deck.id, index]));
    const compareDecks = (a: SavedDeck, b: SavedDeck) => {
        if (sortMode === "alpha") return a.deckName.localeCompare(b.deckName);
        if (sortMode === "cards") return getDeckCardCount(b) - getDeckCardCount(a);
        return (b.updatedAt ?? deckOrder.get(b.id) ?? 0) - (a.updatedAt ?? deckOrder.get(a.id) ?? 0);
    };
    const sortedDecks = [...filteredDecks].sort(compareDecks);
    const pinnedReadyDecks = decks
        .filter((deck) => deck.isFavorite && isDeckReady(deck))
        .sort(compareDecks);
    const copySearchQuery = copyDeckSearch.trim().toLowerCase();
    const copyDeckCandidates = decks.filter((deck) => {
        if (!copySearchQuery) return true;
        return deck.deckName.toLowerCase().includes(copySearchQuery) ||
            getCommanderName(deck).toLowerCase().includes(copySearchQuery) ||
            (deck.tags ?? []).some((tag) => tag.toLowerCase().includes(copySearchQuery));
    });

    return (
        <div className="min-h-screen flex-1 overflow-y-auto bg-[#0D0E12] text-[#F3F4F6]">
            <header className="border-b border-[#2B303D] bg-[#090A0D]">
                <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-5 px-4 py-5 sm:px-6 lg:px-8">
                    <div className="flex min-w-0 items-center gap-4">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#E11D48] text-white">
                            <Layers className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                                <h1 className="text-xl font-bold tracking-tight sm:text-2xl">Your MTG Commander Decks</h1>
                                <span className="rounded-full border border-[#2B303D] bg-[#1A1D24] px-2.5 py-1 text-xs tabular-nums text-[#9CA3AF]">
                                    {decks.length} {decks.length === 1 ? "deck" : "decks"}
                                </span>
                            </div>
                            <p className="mt-1 max-w-2xl text-sm text-[#9CA3AF]">
                                Create, edit, and export your decks directly to Tabletop Simulator. Decks are saved automatically to{" "}
                                {storagePreference === "folder" ? "your local folder." : "your browser."}
                            </p>
                        </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <input
                            ref={multiImportInput}
                            type="file"
                            accept=".json,application/json"
                            multiple
                            onChange={handleMultiImport}
                            className="hidden"
                        />
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => multiImportInput.current?.click()}
                            disabled={isImportingDecks}
                            className="h-9 gap-2 border-[#2B303D] bg-[#1A1D24] text-[#F3F4F6] hover:bg-[#222630]"
                        >
                            {isImportingDecks ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                            {isImportingDecks ? "Importing..." : "Import Multiple Decks"}
                        </Button>
                        <div className="flex items-center gap-2 rounded-lg border border-[#2B303D] bg-[#14161C] p-1.5 pr-2.5">
                            <span
                                aria-label={storageLoading ? "Loading storage" : storagePreference ? "Storage connected" : "Storage not configured"}
                                className={`h-2 w-2 rounded-full ${storageLoading ? "animate-pulse bg-amber-400" : storagePreference ? "bg-emerald-400" : "bg-amber-400"}`}
                            />
                            <div className="hidden flex-col sm:flex">
                                <span className="text-[10px] font-semibold uppercase leading-none text-[#9CA3AF]">Storage</span>
                                <span className="mt-1 text-xs font-medium text-[#F3F4F6]">
                                    {storageLoading
                                        ? "Loading..."
                                        : storagePreference === "folder"
                                            ? "Local Folder"
                                            : storagePreference === "local"
                                                ? "Browser Storage"
                                                : "Not Configured"}
                                </span>
                            </div>
                            {storagePreference && (
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-sm"
                                    onClick={() => setStoragePreference(null)}
                                    className="text-[#9CA3AF] hover:bg-[#222630] hover:text-white"
                                    title="Change Storage Preference"
                                    aria-label="Change storage preference"
                                >
                                    <Settings />
                                </Button>
                            )}
                        </div>
                    </div>
                </div>
            </header>

            <main className="mx-auto flex w-full max-w-[1440px] flex-col gap-8 px-4 py-7 sm:px-6 lg:px-8">
                {storageLoading ? (
                    <div id="deck-load-progress" className="flex w-full flex-col items-center justify-center gap-4 py-20">
                        <div className="flex h-20 w-16 animate-pulse items-center justify-center rounded-lg border-2 border-[#E11D48]/30 bg-[#14161C]">
                            <Loader2 className="h-6 w-6 animate-spin text-[#FB7185]" />
                        </div>
                        <p className="text-sm font-medium text-[#9CA3AF]">
                            Loading decks: <span id="loaded">0</span> / <span id="total">0</span>
                        </p>
                    </div>
                ) : storagePreference === "folder" && !isFolderAuthorized ? (
                    <div className="flex w-full flex-col items-center justify-center px-4 py-16">
                        <div className="flex w-full max-w-md animate-fade-in-up flex-col items-center gap-5 rounded-2xl border border-[#2B303D] bg-[#14161C] p-6 text-center shadow-xl shadow-black/40">
                            <div className="mb-1 flex h-14 w-14 items-center justify-center rounded-2xl border border-[#E11D48]/30 bg-[#E11D48]/10 text-[#FB7185]">
                                <FolderOpen className="h-7 w-7" />
                            </div>
                            <div className="space-y-2">
                                <h2 className="text-lg font-bold">Local Folder Access Paused</h2>
                                <p className="text-xs leading-relaxed text-[#9CA3AF]">
                                    For your security, the browser needs you to confirm access to your local files after reloading. Reconnect to load your decks without choosing the folder again.
                                </p>
                            </div>
                            <div className="mt-2 flex w-full flex-col gap-3 sm:flex-row">
                                <Button
                                    type="button"
                                    onClick={async () => {
                                        setReconnecting(true);
                                        try {
                                            await requestFolderPermission();
                                        } finally {
                                            setReconnecting(false);
                                        }
                                    }}
                                    disabled={reconnecting}
                                    className="flex-1 gap-2 font-semibold"
                                >
                                    {reconnecting ? <Loader2 className="h-4 w-4 animate-spin" /> : <FolderOpen className="h-4 w-4" />}
                                    Reconnect Folder
                                </Button>
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => setStoragePreference(null)}
                                    className="border-[#2B303D] text-xs hover:bg-[#222630]"
                                >
                                    Change Storage
                                </Button>
                            </div>
                        </div>
                    </div>
                ) : (
                    <>
                        {(decks.length > 0 || importSummary || actionFeedback) && (
                            <section aria-label="Search and filter decks" className="flex flex-col gap-4 rounded-xl border border-[#2B303D] bg-[#14161C] p-4">
                                <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
                                    <div className="flex min-w-0 flex-1 flex-col gap-4 lg:flex-row lg:items-center">
                                        <div className="relative w-full max-w-xl">
                                            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]" />
                                            <Input
                                                type="search"
                                                placeholder="Search decks by name, commander, or tag..."
                                                value={searchTerm}
                                                onChange={(event) => setSearchTerm(event.target.value)}
                                                className="h-10 border-[#2B303D] bg-[#090A0D] pl-9 pr-9 text-sm placeholder:text-[#6B7280] focus-visible:border-[#FB7185]"
                                            />
                                            {searchTerm && (
                                                <button
                                                    type="button"
                                                    onClick={() => setSearchTerm("")}
                                                    aria-label="Clear search"
                                                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#9CA3AF] transition-colors hover:text-white"
                                                >
                                                    <X className="h-4 w-4" />
                                                </button>
                                            )}
                                        </div>
                                        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Color identity filter">
                                            <span className="mr-1 text-xs font-medium text-[#9CA3AF]">Color identity:</span>
                                            {DECK_COLORS.map((color) => {
                                                const isSelected = selectedColors.includes(color.code);
                                                return (
                                                    <Button
                                                        key={color.code}
                                                        type="button"
                                                        variant="outline"
                                                        size="icon-sm"
                                                        aria-pressed={isSelected}
                                                        aria-label={`Filter by ${color.label}`}
                                                        title={`Filter by ${color.label}`}
                                                        onClick={() => setSelectedColors((current) =>
                                                            isSelected
                                                                ? current.filter((value) => value !== color.code)
                                                                : [...current, color.code]
                                                        )}
                                                        className={`h-8 w-8 border-[#2B303D] bg-[#1A1D24] p-1 hover:bg-[#222630] ${isSelected ? "border-[#FB7185] ring-1 ring-[#FB7185]" : ""}`}
                                                    >
                                                        <Image
                                                            src={getManaSymbolUrl(color.code)}
                                                            alt=""
                                                            width={20}
                                                            height={20}
                                                            unoptimized
                                                            className="h-5 w-5"
                                                        />
                                                    </Button>
                                                );
                                            })}
                                            {selectedColors.length > 0 && (
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="xs"
                                                    onClick={() => setSelectedColors([])}
                                                    className="text-xs text-[#9CA3AF] hover:text-white"
                                                >
                                                    Clear colors
                                                </Button>
                                            )}
                                        </div>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-2">
                                        <label className="sr-only" htmlFor="deck-sort">Sort decks</label>
                                        <select
                                            id="deck-sort"
                                            value={sortMode}
                                            onChange={(event) => setSortMode(event.target.value as DeckSortMode)}
                                            className="h-9 rounded-lg border border-[#2B303D] bg-[#1A1D24] px-3 text-xs text-[#F3F4F6] focus:border-[#FB7185] focus:outline-none"
                                        >
                                            <option value="recent">Sort: Recently Edited</option>
                                            <option value="alpha">Sort: Name (A–Z)</option>
                                            <option value="cards">Sort: Card Count</option>
                                        </select>
                                        <div className="flex items-center rounded-lg border border-[#2B303D] bg-[#1A1D24] p-1" role="group" aria-label="View mode">
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="icon-xs"
                                                aria-label="Grid view"
                                                aria-pressed={viewMode === "grid"}
                                                onClick={() => setViewMode("grid")}
                                                className={viewMode === "grid" ? "bg-[#2B303D] text-white" : "text-[#9CA3AF]"}
                                            >
                                                <Grid2X2 />
                                            </Button>
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="icon-xs"
                                                aria-label="Compact list view"
                                                aria-pressed={viewMode === "list"}
                                                onClick={() => setViewMode("list")}
                                                className={viewMode === "list" ? "bg-[#2B303D] text-white" : "text-[#9CA3AF]"}
                                            >
                                                <List />
                                            </Button>
                                        </div>
                                    </div>
                                </div>

                                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#2B303D] pt-3">
                                    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Deck status filters">
                                        {([
                                            { value: "all", label: "All Decks", count: decks.length },
                                            { value: "favorite", label: "Favorites", count: favoriteCount },
                                            { value: "incomplete", label: "Incomplete (<100)", count: incompleteCount },
                                        ] as const).map((filter) => {
                                            const isSelected = statusFilter === filter.value;
                                            return (
                                                <Button
                                                    key={filter.value}
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    aria-pressed={isSelected}
                                                    onClick={() => setStatusFilter(filter.value)}
                                                    className={`h-8 gap-1.5 rounded-full border px-3 text-xs ${isSelected ? "border-[#E11D48] bg-[#E11D48] text-white hover:bg-[#BE123C]" : "border-[#2B303D] bg-[#1A1D24] text-[#9CA3AF] hover:text-white"}`}
                                                >
                                                    {filter.value === "favorite" && <Star className="h-3.5 w-3.5 fill-current" />}
                                                    {filter.value === "incomplete" && <CircleAlert className="h-3.5 w-3.5" />}
                                                    {filter.label}
                                                    <span className="tabular-nums opacity-80">{filter.count}</span>
                                                </Button>
                                            );
                                        })}
                                    </div>
                                    <span role="status" className="text-xs tabular-nums text-[#9CA3AF]">
                                        Showing {sortedDecks.length} of {decks.length} decks
                                    </span>
                                </div>
                                {(importSummary || actionFeedback) && (
                                    <div className="space-y-1 text-xs">
                                        {importSummary && (
                                            <p role={importHadErrors ? "alert" : "status"} className={importHadErrors ? "text-amber-300" : "text-emerald-300"}>
                                                {importSummary}
                                            </p>
                                        )}
                                        {actionFeedback && (
                                            <p role={actionFeedbackIsError ? "alert" : "status"} className={actionFeedbackIsError ? "text-amber-300" : "text-emerald-300"}>
                                                {actionFeedback}
                                            </p>
                                        )}
                                    </div>
                                )}
                            </section>
                        )}

                        {decks.length > 0 && (
                            <section aria-labelledby="pinned-heading" className="flex flex-col gap-4">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                        <Pin className="h-4 w-4 fill-amber-400 text-amber-400" />
                                        <h2 id="pinned-heading" className="text-lg font-semibold">Pinned &amp; Ready for Tabletop Simulator</h2>
                                    </div>
                                    <span className="text-xs text-[#9CA3AF]">One-click export for your regular pod decks</span>
                                </div>
                                {pinnedReadyDecks.length > 0 ? (
                                    <div className="grid grid-cols-1 items-stretch gap-3 md:grid-cols-2 xl:grid-cols-3">
                                        {pinnedReadyDecks.map((deck) => {
                                            const colorIdentity = getDeckColorIdentity(deck);
                                            return (
                                                <article key={deck.id} className="flex min-w-0 items-center justify-between gap-3 rounded-xl border border-[#2B303D] bg-[#14161C] p-3 transition-colors hover:border-[#6B7280] hover:bg-[#1A1D24]">
                                                    <div className="flex min-w-0 items-center gap-3">
                                                        <div
                                                            role="img"
                                                            aria-label={`${deck.deckName} artwork`}
                                                            className="h-12 w-16 shrink-0 rounded-md border border-[#2B303D] bg-cover bg-center"
                                                            style={{ backgroundImage: `url("${getDeckArt(deck)}")` }}
                                                        />
                                                        <div className="min-w-0">
                                                            <div className="flex min-w-0 items-center gap-2">
                                                                <h3 className="truncate text-sm font-semibold">{deck.deckName}</h3>
                                                                <div className="flex shrink-0 items-center gap-1" aria-label="Color identity">
                                                                    {DECK_COLORS.filter((color) => colorIdentity?.has(color.code)).map((color) => (
                                                                        <span
                                                                            key={color.code}
                                                                            title={color.label}
                                                                            className={`h-2 w-2 rounded-full ${color.code === "W" ? "bg-amber-100" : color.code === "U" ? "bg-blue-500" : color.code === "B" ? "bg-violet-500" : color.code === "R" ? "bg-red-500" : "bg-green-500"}`}
                                                                        />
                                                                    ))}
                                                                </div>
                                                            </div>
                                                            <p className="truncate text-xs text-[#9CA3AF]">
                                                                {getCommanderName(deck)} · {getDeckCardCount(deck)}/100
                                                            </p>
                                                        </div>
                                                    </div>
                                                    <Button
                                                        type="button"
                                                        variant="outline"
                                                        size="sm"
                                                        onClick={() => void handleQuickExport(deck)}
                                                        disabled={exportingDeckId !== null}
                                                        className="h-8 shrink-0 gap-1.5 border-[#2B303D] bg-[#222630] px-2 text-xs hover:bg-[#E11D48] hover:text-white"
                                                    >
                                                        {exportingDeckId === deck.id ? <Loader2 className="animate-spin" /> : <Download />}
                                                        <span>Export TTS</span>
                                                    </Button>
                                                </article>
                                            );
                                        })}
                                    </div>
                                ) : (
                                    <p className="rounded-lg border border-dashed border-[#2B303D] bg-[#14161C]/70 px-4 py-3 text-sm text-[#9CA3AF]">
                                        Favorite a complete 100-card deck with a commander to pin it here for quick export.
                                    </p>
                                )}
                            </section>
                        )}

                        <section aria-labelledby="library-heading" className="flex flex-col gap-4">
                            <div className="flex items-center justify-between">
                                <h2 id="library-heading" className="text-lg font-semibold">All Decks</h2>
                                <span className="text-xs text-[#9CA3AF]">{sortedDecks.length} shown</span>
                            </div>
                            <div className={viewMode === "grid"
                                ? "grid grid-cols-1 items-stretch gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
                                : "grid grid-cols-1 items-stretch gap-3"
                            }>
                                {statusFilter === "all" && !searchTerm && (
                                    <Card
                                        role="button"
                                        tabIndex={0}
                                        onClick={handleOpenCreateModal}
                                        onKeyDown={(event) => {
                                            if (event.key === "Enter" || event.key === " ") {
                                                event.preventDefault();
                                                handleOpenCreateModal();
                                            }
                                        }}
                                        className={`group flex cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-[#2B303D] bg-[#090A0D] p-6 text-center transition-colors hover:border-[#E11D48] hover:bg-[#14161C] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FB7185] ${viewMode === "grid" ? "min-h-[270px]" : "min-h-[150px]"}`}
                                    >
                                        <div className="flex h-12 w-12 items-center justify-center rounded-full border border-[#2B303D] bg-[#1A1D24] text-[#FB7185] transition-colors group-hover:border-[#E11D48]">
                                            <Plus className="h-6 w-6" />
                                        </div>
                                        <div>
                                            <h3 className="text-sm font-semibold">Create New Deck</h3>
                                            <p className="mt-1 text-xs text-[#9CA3AF]">Start from scratch or copy an existing deck</p>
                                        </div>
                                    </Card>
                                )}

                                {sortedDecks.map((deck) => {
                                    const totalQty = getDeckCardCount(deck);
                                    const gcCount = countGameChangers(deck);
                                    const bannedCount = countBannedCards(deck);
                                    const commanderName = getCommanderName(deck);
                                    const backgroundArt = getDeckArt(deck);
                                    const isConfirmingDelete = deletingId === deck.id;
                                    const colors = getDeckColorIdentity(deck);

                                    return (
                                        <Card
                                            key={deck.id}
                                            className={`group relative min-w-0 gap-0 overflow-hidden rounded-xl border border-[#2B303D] bg-[#14161C] p-0 transition-colors hover:border-[#6B7280] hover:bg-[#1A1D24] ${viewMode === "grid" ? "flex h-full flex-col" : "grid min-h-[168px] grid-cols-[120px_minmax(0,1fr)] sm:grid-cols-[180px_minmax(0,1fr)]"}`}
                                        >
                                            <div
                                                role="img"
                                                aria-label={`${deck.deckName} artwork`}
                                                className={`relative overflow-hidden bg-[#090A0D] bg-cover bg-center ${viewMode === "grid" ? "aspect-video" : "min-h-full"}`}
                                                style={{ backgroundImage: `url("${backgroundArt}")`, backgroundPosition: "center 40%" }}
                                            >
                                                <div className={`absolute inset-0 ${viewMode === "grid" ? "bg-gradient-to-t from-black/60 to-transparent" : "bg-gradient-to-r from-transparent to-black/25"}`} />
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="icon-sm"
                                                    aria-label={deck.isFavorite ? `Remove ${deck.deckName} from favorites` : `Add ${deck.deckName} to favorites`}
                                                    aria-pressed={!!deck.isFavorite}
                                                    title={deck.isFavorite ? "Remove from favorites" : "Add to favorites"}
                                                    onClick={() => void handleToggleFavorite(deck)}
                                                    disabled={favoritingDeckId !== null}
                                                    className="absolute left-2.5 top-2.5 z-10 rounded-full border border-white/15 bg-black/70 text-amber-300 hover:bg-black/90"
                                                >
                                                    {favoritingDeckId === deck.id
                                                        ? <Loader2 className="animate-spin" />
                                                        : <Star className={deck.isFavorite ? "fill-current" : ""} />}
                                                </Button>
                                                <Badge className={`absolute right-2.5 top-2.5 z-10 border border-[#2B303D] font-mono text-[10px] ${totalQty < 100 ? "bg-amber-950/90 text-amber-200" : "bg-black/75 text-white"}`}>
                                                    {totalQty}/100
                                                </Badge>
                                            </div>
                                            <div className="flex min-w-0 flex-1 flex-col justify-between gap-3 p-3.5">
                                                <div className="min-w-0 space-y-2">
                                                    <div className="flex items-start justify-between gap-2">
                                                        <div className="min-w-0">
                                                            <h3 className="truncate text-sm font-semibold text-[#F3F4F6] transition-colors group-hover:text-[#FB7185]">{deck.deckName}</h3>
                                                            <p className="mt-1 truncate text-xs text-[#9CA3AF]">{commanderName}</p>
                                                        </div>
                                                        <div className="flex shrink-0 items-center gap-1" aria-label="Color identity">
                                                            {DECK_COLORS.filter((color) => colors?.has(color.code)).map((color) => (
                                                                <span
                                                                    key={color.code}
                                                                    title={color.label}
                                                                    className={`h-2.5 w-2.5 rounded-full ${color.code === "W" ? "bg-amber-100" : color.code === "U" ? "bg-blue-500" : color.code === "B" ? "bg-violet-500" : color.code === "R" ? "bg-red-500" : "bg-green-500"}`}
                                                                />
                                                            ))}
                                                        </div>
                                                    </div>
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        {isDeckReady(deck) && (
                                                            <span className="inline-flex items-center gap-1 text-[11px] text-emerald-300">
                                                                <CheckCircle2 className="h-3 w-3" />
                                                                Ready
                                                            </span>
                                                        )}
                                                        {gcCount > 0 && (
                                                            <Badge variant="outline" className="h-5 border-[#2B303D] bg-[#222630] px-1.5 text-[10px] text-[#CBD5E1]">
                                                                {gcCount} GC
                                                            </Badge>
                                                        )}
                                                        {bannedCount > 0 && (
                                                            <Badge variant="outline" className="h-5 border-red-500/40 bg-red-950/60 px-1.5 text-[10px] text-red-300">
                                                                <ShieldAlert className="mr-1 h-3 w-3" />
                                                                {bannedCount} banned
                                                            </Badge>
                                                        )}
                                                    </div>
                                                </div>
                                                {isConfirmingDelete ? (
                                                    <div className="flex items-center justify-between gap-2 rounded-md bg-red-950/80 p-2 text-xs text-red-100">
                                                        <span>Delete this deck?</span>
                                                        <div className="flex gap-1.5">
                                                            <Button
                                                                type="button"
                                                                size="xs"
                                                                variant="destructive"
                                                                onClick={() => {
                                                                    void dispatch({ type: "DELETE_DECK", deckId: deck.id });
                                                                    setDeletingId(null);
                                                                }}
                                                            >
                                                                Delete
                                                            </Button>
                                                            <Button type="button" size="xs" variant="outline" onClick={() => setDeletingId(null)}>
                                                                Cancel
                                                            </Button>
                                                        </div>
                                                    </div>
                                                ) : (
                                                    <div className="flex flex-wrap items-center gap-1.5 border-t border-[#2B303D] pt-2">
                                                        <Button
                                                            type="button"
                                                            variant="secondary"
                                                            size="sm"
                                                            onClick={() => void dispatch({ type: "OPEN_DECK", deckId: deck.id })}
                                                            className="h-7 gap-1 bg-white px-2 text-[10px] font-bold text-black hover:bg-white/90"
                                                        >
                                                            Edit <ArrowRight />
                                                        </Button>
                                                        <Button
                                                            type="button"
                                                            variant="outline"
                                                            size="sm"
                                                            onClick={() => void handleQuickExport(deck)}
                                                            disabled={totalQty === 0 || exportingDeckId !== null}
                                                            className="h-7 gap-1 border-[#2B303D] bg-[#222630] px-2 text-[10px] hover:bg-[#E11D48] hover:text-white"
                                                            title="Export to Tabletop Simulator"
                                                        >
                                                            {exportingDeckId === deck.id ? <Loader2 className="animate-spin" /> : <Download />}
                                                            Export
                                                        </Button>
                                                        {onOpenSplit && (
                                                            <Button
                                                                type="button"
                                                                variant="ghost"
                                                                size="icon-xs"
                                                                onClick={() => onOpenSplit(deck.id)}
                                                                title="Open in Split Screen"
                                                                aria-label={`Open ${deck.deckName} in split screen`}
                                                                className="text-[#9CA3AF] hover:text-white"
                                                            >
                                                                <Columns />
                                                            </Button>
                                                        )}
                                                        <Button
                                                            type="button"
                                                            variant="ghost"
                                                            size="icon-xs"
                                                            onClick={() => void dispatch({
                                                                type: "DUPLICATE_DECK",
                                                                deckId: deck.id,
                                                                newDeckId: `deck-${Date.now()}`,
                                                            })}
                                                            title="Duplicate"
                                                            aria-label={`Duplicate ${deck.deckName}`}
                                                            className="text-[#9CA3AF] hover:text-white"
                                                        >
                                                            <Copy />
                                                        </Button>
                                                        <Button
                                                            type="button"
                                                            variant="ghost"
                                                            size="icon-xs"
                                                            onClick={() => setDeletingId(deck.id)}
                                                            title="Delete"
                                                            aria-label={`Delete ${deck.deckName}`}
                                                            className="text-[#9CA3AF] hover:text-red-300"
                                                        >
                                                            <Trash2 />
                                                        </Button>
                                                    </div>
                                                )}
                                            </div>
                                        </Card>
                                    );
                                })}
                            </div>

                            {decks.length === 0 && (
                                <div className="mx-auto mt-4 max-w-md rounded-xl border border-[#2B303D] bg-[#14161C] px-6 py-12 text-center">
                                    <Layers className="mx-auto mb-3 h-8 w-8 text-[#9CA3AF]" />
                                    <h3 className="text-sm font-semibold">You don&apos;t have any saved decks</h3>
                                    <p className="mt-1 text-xs text-[#9CA3AF]">Create a new deck or import a Tabletop Simulator JSON file to get started.</p>
                                </div>
                            )}
                            {decks.length > 0 && sortedDecks.length === 0 && (
                                <div className="mx-auto mt-4 max-w-md rounded-xl border border-[#2B303D] bg-[#14161C] px-6 py-12 text-center">
                                    <Search className="mx-auto mb-3 h-8 w-8 text-[#9CA3AF]" />
                                    <h3 className="text-sm font-semibold">No decks match these filters</h3>
                                    <p className="mt-1 text-xs text-[#9CA3AF]">Try another search, status, or color combination.</p>
                                </div>
                            )}
                        </section>
                    </>
                )}
            </main>

            {/* Create Deck Modal */}
            <Dialog open={isCreateModalOpen} onOpenChange={setIsCreateModalOpen}>
                <DialogContent className="bg-card border-border sm:max-w-[480px]">
                    <DialogHeader>
                        <DialogTitle>Create New Deck</DialogTitle>
                        <DialogDescription>Choose a name and optionally copy cards from one of your decks.</DialogDescription>
                    </DialogHeader>
                    <form className="grid gap-5 pt-2" onSubmit={handleCreateDeck}>
                        <div className="grid gap-2">
                            <label htmlFor="create-deck-name" className="text-sm font-medium">Deck name</label>
                            <Input
                                id="create-deck-name"
                                value={createDeckName}
                                onChange={(event) => setCreateDeckName(event.target.value)}
                                onFocus={() => setIsCopyDeckListOpen(false)}
                                placeholder="New Deck"
                                maxLength={100}
                            />
                            <p className="text-xs text-muted-foreground">Leave blank to use &quot;New Deck&quot;.</p>
                        </div>

                        <div className="flex items-center gap-3" aria-hidden="true">
                            <div className="h-px flex-1 bg-border" />
                            <span className="text-xs font-medium text-muted-foreground">OR COPY FROM</span>
                            <div className="h-px flex-1 bg-border" />
                        </div>

                        <div className="grid gap-2">
                            <label htmlFor="copy-deck-search" className="text-sm font-medium">Search your decks</label>
                            <div className="relative">
                                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                                <Input
                                    id="copy-deck-search"
                                    role="combobox"
                                    aria-autocomplete="list"
                                    aria-controls="copy-deck-options"
                                    aria-expanded={isCopyDeckListOpen}
                                    aria-activedescendant={
                                        isCopyDeckListOpen && copyDeckCandidates[activeCopyDeckIndex]
                                            ? `copy-deck-option-${activeCopyDeckIndex}`
                                            : undefined
                                    }
                                    autoComplete="off"
                                    value={copyDeckSearch}
                                    onFocus={() => setIsCopyDeckListOpen(true)}
                                    onChange={(event) => {
                                        setCopyDeckSearch(event.target.value);
                                        setCopyFromDeckId(null);
                                        setActiveCopyDeckIndex(0);
                                        setIsCopyDeckListOpen(true);
                                    }}
                                    onKeyDown={(event) => {
                                        if (event.key === "ArrowDown" && copyDeckCandidates.length > 0) {
                                            event.preventDefault();
                                            setIsCopyDeckListOpen(true);
                                            setActiveCopyDeckIndex((index) => Math.min(index + 1, copyDeckCandidates.length - 1));
                                        } else if (event.key === "ArrowUp" && copyDeckCandidates.length > 0) {
                                            event.preventDefault();
                                            setActiveCopyDeckIndex((index) => Math.max(index - 1, 0));
                                        } else if (event.key === "Enter" && isCopyDeckListOpen && copyDeckCandidates[activeCopyDeckIndex]) {
                                            event.preventDefault();
                                            const deck = copyDeckCandidates[activeCopyDeckIndex];
                                            setCopyFromDeckId(deck.id);
                                            setCopyDeckSearch(deck.deckName);
                                            setIsCopyDeckListOpen(false);
                                        } else if (event.key === "Escape" && isCopyDeckListOpen) {
                                            event.preventDefault();
                                            setIsCopyDeckListOpen(false);
                                        }
                                    }}
                                    placeholder="Search by deck or commander"
                                    className="pl-9 pr-9"
                                />
                                {copyDeckSearch && (
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon"
                                        aria-label="Clear deck search"
                                        className="absolute right-1 top-1/2 h-7 w-7 -translate-y-1/2 text-muted-foreground"
                                        onClick={() => {
                                            setCopyDeckSearch("");
                                            setCopyFromDeckId(null);
                                            setActiveCopyDeckIndex(0);
                                            setIsCopyDeckListOpen(true);
                                        }}
                                    >
                                        <X className="h-4 w-4" />
                                    </Button>
                                )}
                                {isCopyDeckListOpen && (
                                    <div
                                        id="copy-deck-options"
                                        role="listbox"
                                        aria-label="Decks to copy"
                                        className="custom-scrollbar absolute z-50 mt-1 max-h-56 w-full overflow-y-auto rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-md"
                                    >
                                        {copyDeckCandidates.length === 0 ? (
                                            <p className="px-3 py-2 text-sm text-muted-foreground">
                                                {decks.length === 0 ? "No saved decks available yet." : "No matching decks found."}
                                            </p>
                                        ) : copyDeckCandidates.map((deck, index) => (
                                            <button
                                                key={deck.id}
                                                id={`copy-deck-option-${index}`}
                                                type="button"
                                                role="option"
                                                aria-selected={copyFromDeckId === deck.id}
                                                onMouseEnter={() => setActiveCopyDeckIndex(index)}
                                                onMouseDown={(event) => event.preventDefault()}
                                                onClick={() => {
                                                    setCopyFromDeckId(deck.id);
                                                    setCopyDeckSearch(deck.deckName);
                                                    setActiveCopyDeckIndex(index);
                                                    setIsCopyDeckListOpen(false);
                                                }}
                                                className={`flex w-full items-center justify-between rounded-sm px-3 py-2 text-left text-sm hover:bg-accent hover:text-accent-foreground ${
                                                    index === activeCopyDeckIndex ? "bg-accent text-accent-foreground" : ""
                                                }`}
                                            >
                                                <span className="min-w-0">
                                                    <span className="block truncate font-medium">{deck.deckName}</span>
                                                    <span className="block truncate text-xs text-muted-foreground">{getCommanderName(deck)}</span>
                                                </span>
                                                {copyFromDeckId === deck.id && <CheckCircle2 className="ml-3 h-4 w-4 shrink-0 text-primary" />}
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>
                            {copyFromDeckId && (
                                <p className="text-xs text-muted-foreground">
                                    A copy of {decks.find((deck) => deck.id === copyFromDeckId)?.deckName} will be created.
                                </p>
                            )}
                        </div>

                        {createDeckError && (
                            <p role="alert" className="flex items-start gap-2 text-sm text-destructive">
                                <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />
                                {createDeckError}
                            </p>
                        )}

                        <DialogFooter>
                            <Button type="button" variant="outline" disabled={isCreatingDeck} onClick={() => setIsCreateModalOpen(false)}>
                                Cancel
                            </Button>
                            <Button type="submit" disabled={isCreatingDeck}>
                                {isCreatingDeck ? "Creating..." : "Create Deck"}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </div>
    );
}
