"use node";

import type { Doc, Id } from "./_generated/dataModel";
import type { ActionCtx } from "./_generated/server";
import { action } from "./_generated/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { getRecentlyPlayed, getTopArtists, getTopTracks, getTracksByIds } from "../lib/spotify";
import {
  buildTasteProfile,
  buildTopGenres,
  mapSpotifyTopArtists,
  mapSpotifyTopTracks,
} from "../lib/spotify-live";
import { getSpotifyToken } from "./spotify/tokenHelper";
import type { SpotifyPlayHistoryItem } from "../types/spotify";

const timeRangeValidator = v.union(
  v.literal("short_term"),
  v.literal("medium_term"),
  v.literal("long_term")
);

type TimeRangeValue = "short_term" | "medium_term" | "long_term";

interface SnapshotGroup<T extends { rank: number }> {
  syncedAt: number;
  items: T[];
}

interface CurrentUserTopDataResult {
  tracks: ReturnType<typeof mapSpotifyTopTracks>;
  artists: ReturnType<typeof mapSpotifyTopArtists>;
  genres: ReturnType<typeof buildTopGenres>;
  tasteProfile: ReturnType<typeof buildTasteProfile>;
  hasComparisonSnapshot: boolean;
  previousTrackSnapshotSyncedAt: number | null;
  previousArtistSnapshotSyncedAt: number | null;
  previousGenreSnapshotSyncedAt: number | null;
  previousTrackRanks: Record<string, number>;
  previousArtistRanks: Record<string, number>;
  previousGenreRanks: Record<string, number>;
}

interface PublicCardDataResult {
  user: {
    displayName: string;
    avatarUrl?: string;
  };
  tracks: ReturnType<typeof mapSpotifyTopTracks>;
  artists: ReturnType<typeof mapSpotifyTopArtists>;
  genres: ReturnType<typeof buildTopGenres>;
}

interface TrackSnapshotMetadataResult {
  trackSpotifyId: string;
  popularity: number;
  durationMs: number;
  albumExternalUrl?: string;
  artistSpotifyIds: string[];
  externalUrl: string;
}

interface RecentlyPlayedItemResult {
  trackSpotifyId: string;
  trackName: string;
  albumName: string;
  albumSpotifyId?: string;
  albumImageUrl?: string;
  artistNames: string[];
  artistSpotifyIds: string[];
  externalUrl: string;
  playedAt: number;
}

function getComparisonSnapshot<T extends { rank: number }>(
  snapshots: SnapshotGroup<T>[]
): SnapshotGroup<T> | null {
  if (snapshots.length === 0) return null;

  // The newest saved snapshot is the current snapshot for the response because
  // we persist it before loading history. Compare against the one before it.
  return snapshots[1] ?? null;
}

function buildRankMap<T extends { rank: number }>(
  snapshot: SnapshotGroup<T> | null,
  getId: (item: T) => string
): Record<string, number> | null {
  if (!snapshot) return null;
  return Object.fromEntries(
    snapshot.items.map((item) => [getId(item), item.rank])
  );
}

async function getSpotifyUserByBetterAuthUserIdOrThrow(
  ctx: ActionCtx,
  betterAuthUserId: string
): Promise<Doc<"spotifyUsers">> {
  const spotifyUser = await ctx.runQuery(
    internal.users.getSpotifyUserByBetterAuthUserId,
    { betterAuthUserId }
  );

  if (!spotifyUser) {
    throw new Error("Spotify user not initialized.");
  }

  return spotifyUser;
}

async function maybeSaveSnapshot(
  ctx: ActionCtx,
  spotifyUserId: Id<"spotifyUsers">,
  timeRange: TimeRangeValue,
  tracks: ReturnType<typeof mapSpotifyTopTracks>,
  artists: ReturnType<typeof mapSpotifyTopArtists>,
  genres: ReturnType<typeof buildTopGenres>
): Promise<number | null> {
  return ctx.runMutation(internal.topHistory.saveSnapshotBundleIfNeeded, {
    spotifyUserId,
    timeRange,
    tracks: tracks.map((track) => ({
      rank: track.rank,
      trackSpotifyId: track.trackSpotifyId,
      trackName: track.trackName,
      albumName: track.albumName,
      albumExternalUrl: track.albumExternalUrl,
      albumImageUrl: track.albumImageUrl,
      artistNames: track.artistNames,
      artistSpotifyIds: track.artistSpotifyIds,
      durationMs: track.durationMs,
      popularity: track.popularity,
      externalUrl: track.externalUrl,
    })),
    artists: artists.map((artist) => ({
      rank: artist.rank,
      artistSpotifyId: artist.artistSpotifyId,
      artistName: artist.artistName,
      imageUrl: artist.imageUrl,
      genres: artist.genres,
    })),
    genres: genres.map((genre) => ({
      rank: genre.rank,
      genre: genre.genre,
      count: genre.count,
    })),
  });
}

export const getCurrentUserTopData = action({
  args: { timeRange: timeRangeValidator },
  handler: async (ctx, { timeRange }): Promise<CurrentUserTopDataResult> => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      throw new Error("Not authenticated");
    }

    const spotifyUser = await getSpotifyUserByBetterAuthUserIdOrThrow(
      ctx,
      identity.subject
    );
    const accessToken = await getSpotifyToken(ctx, identity.subject);

    const [tracksResponse, artistsResponse] = await Promise.all([
      getTopTracks(accessToken, timeRange, 50),
      getTopArtists(accessToken, timeRange, 50),
    ]);

    const tracks = mapSpotifyTopTracks(tracksResponse.items);
    const artists = mapSpotifyTopArtists(artistsResponse.items);
    const genres = buildTopGenres(artists);
    const tasteProfile = buildTasteProfile(artists);

    await maybeSaveSnapshot(
      ctx,
      spotifyUser._id,
      timeRange,
      tracks,
      artists,
      genres
    );

    const [trackHistory, artistHistory, genreHistory] = await Promise.all([
      ctx.runQuery(internal.topHistory.getTopTracksHistoryByUser, {
        spotifyUserId: spotifyUser._id,
        timeRange,
        limit: 2,
      }),
      ctx.runQuery(internal.topHistory.getTopArtistsHistoryByUser, {
        spotifyUserId: spotifyUser._id,
        timeRange,
        limit: 2,
      }),
      ctx.runQuery(internal.topHistory.getTopGenresHistoryByUser, {
        spotifyUserId: spotifyUser._id,
        timeRange,
        limit: 2,
      }),
    ]);

    const previousTrackSnapshot = getComparisonSnapshot(trackHistory);
    const previousArtistSnapshot = getComparisonSnapshot(artistHistory);
    const previousGenreSnapshot = getComparisonSnapshot(genreHistory);

    const previousTracks = buildRankMap(
      previousTrackSnapshot,
      (item: { trackSpotifyId: string }) => item.trackSpotifyId
    );
    const previousArtists = buildRankMap(
      previousArtistSnapshot,
      (item: { artistSpotifyId: string }) => item.artistSpotifyId
    );
    const previousGenres = buildRankMap(
      previousGenreSnapshot,
      (item: { genre: string }) => item.genre
    );

    return {
      tracks,
      artists,
      genres,
      tasteProfile,
      hasComparisonSnapshot:
        previousTracks !== null ||
        previousArtists !== null ||
        previousGenres !== null,
      previousTrackSnapshotSyncedAt: previousTrackSnapshot?.syncedAt ?? null,
      previousArtistSnapshotSyncedAt: previousArtistSnapshot?.syncedAt ?? null,
      previousGenreSnapshotSyncedAt: previousGenreSnapshot?.syncedAt ?? null,
      previousTrackRanks: previousTracks ?? {},
      previousArtistRanks: previousArtists ?? {},
      previousGenreRanks: previousGenres ?? {},
    };
  },
});

export const getPublicCardData = action({
  args: {
    spotifyUserId: v.id("spotifyUsers"),
    timeRange: timeRangeValidator,
  },
  handler: async (
    ctx,
    { spotifyUserId, timeRange }
  ): Promise<PublicCardDataResult | null> => {
    const spotifyUser = await ctx.runQuery(internal.users.getSpotifyUserById, {
      id: spotifyUserId,
    });

    if (!spotifyUser) {
      return null;
    }

    let accessToken: string;
    try {
      accessToken = await getSpotifyToken(ctx, spotifyUser.betterAuthUserId);
    } catch {
      return {
        user: {
          displayName: spotifyUser.displayName,
          avatarUrl: spotifyUser.avatarUrl,
        },
        tracks: [],
        artists: [],
        genres: [],
      };
    }

    const [tracksResponse, artistsResponse] = await Promise.all([
      getTopTracks(accessToken, timeRange, 50),
      getTopArtists(accessToken, timeRange, 50),
    ]);

    const tracks = mapSpotifyTopTracks(tracksResponse.items);
    const artists = mapSpotifyTopArtists(artistsResponse.items);
    const genres = buildTopGenres(artists, 5);

    return {
      user: {
        displayName: spotifyUser.displayName,
        avatarUrl: spotifyUser.avatarUrl,
      },
      tracks,
      artists,
      genres,
    };
  },
});

export const getTrackSnapshotMetadata = action({
  args: {
    trackIds: v.array(v.string()),
  },
  handler: async (
    ctx,
    { trackIds }
  ): Promise<TrackSnapshotMetadataResult[]> => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      throw new Error("Not authenticated");
    }

    if (trackIds.length === 0) {
      return [];
    }

    const accessToken = await getSpotifyToken(ctx, identity.subject);
    const uniqueTrackIds = [...new Set(trackIds)];
    const tracks = await getTracksByIds(accessToken, uniqueTrackIds);

    return tracks.map((track) => ({
      trackSpotifyId: track.id,
      popularity: track.popularity,
      durationMs: track.duration_ms,
      albumExternalUrl: track.album.external_urls?.spotify,
      artistSpotifyIds: track.artists.map((artist) => artist.id),
      externalUrl: track.external_urls.spotify,
    }));
  },
});

export const getCurrentUserRecentlyPlayed = action({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, { limit = 50 }): Promise<RecentlyPlayedItemResult[]> => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");

    const accessToken = await getSpotifyToken(ctx, identity.subject);
    const historyLimit = Math.max(1, Math.min(100, Math.floor(limit)));
    const items: SpotifyPlayHistoryItem[] = [];
    let before: string | undefined;

    while (items.length < historyLimit) {
      const pageSize = Math.min(50, historyLimit - items.length);
      const response = await getRecentlyPlayed(accessToken, pageSize, undefined, before);
      items.push(...response.items.slice(0, pageSize));

      const nextBefore = response.cursors?.before;
      if (!response.items.length || !response.next || !nextBefore || nextBefore === before) {
        break;
      }

      before = nextBefore;
    }

    return items.map((item) => ({
      trackSpotifyId: item.track.id,
      trackName: item.track.name,
      albumName: item.track.album.name,
      albumSpotifyId: item.track.album.id,
      albumImageUrl: item.track.album.images[0]?.url,
      artistNames: item.track.artists.map((artist) => artist.name),
      artistSpotifyIds: item.track.artists.map((artist) => artist.id),
      externalUrl: item.track.external_urls.spotify,
      playedAt: new Date(item.played_at).getTime(),
    }));
  },
});
