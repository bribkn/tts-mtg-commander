import type { DeckState, SavedDeck, FavoriteArt } from '../deck-store';
import type { ScryfallCard, CardCategory } from '../scryfall';

export interface StorageAdapter {
  /**
   * Initializes the storage adapter (e.g. asking for permissions, loading handles)
   */
  init(): Promise<void>;

  /**
   * Checks if permission is currently granted (optional).
   */
  hasPermission?(): Promise<boolean>;

  /**
   * Loads the full state from the storage medium.
   * Return null if no state exists (new user).
   */
  loadState(): Promise<DeckState | null>;

  /**
   * Lazily loads the full deck details (such as Scryfall API data) for a stub deck.
   */
  loadFullDeck?(deck: SavedDeck): Promise<SavedDeck | null>;

  /**
   * Called when a deck is modified (created, updated).
   */
  saveDeck(deck: SavedDeck): Promise<void>;

  /**
   * Called when a deck is deleted.
   */
  deleteDeck(deckId: string): Promise<void>;

  /**
   * Saves the global settings/collections (cardbacks, favorite arts).
   */
  saveSettings(settings: {
    savedCardbacks?: string[];
    favoriteArts?: FavoriteArt[];
  }): Promise<void>;
}
