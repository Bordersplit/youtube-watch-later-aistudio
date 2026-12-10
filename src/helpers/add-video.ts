import {
  addToWatchLater,
  markNotificationAsRead,
  removeFromPlaylist,
} from '~/helpers/api'
import { DEFAULT_PLAYLIST_ID, parsePlaylistId } from '~/helpers/browser'
import { elementIsInNotification } from '~/helpers/matching'
import { useWatchLaterStore } from '~/store'

const ERROR_DISPLAY_MS = 2000

// Shared by the button and the thumbnail trigger. Progress lives in the store,
// keyed by video id, so every button/overlay showing the video follows along.
export const addVideoToWatchLater = (element: Element, videoId: string) => {
  const state = useWatchLaterStore.getState()
  const { ytData } = state
  const playlistId = parsePlaylistId(
    state.targetPlaylistId || DEFAULT_PLAYLIST_ID,
  )

  if (!ytData) return
  if (
    state.pendingVideoIds.has(videoId) ||
    state.addedVideoIds.has(videoId) ||
    state.erroredVideoIds.has(videoId)
  ) {
    return
  }

  state.markVideoAsPending(videoId)

  addToWatchLater(ytData, videoId, playlistId)
    .then(() => {
      state.markVideoAsAdded(videoId)

      if (elementIsInNotification(element)) {
        markNotificationAsRead(ytData, element)
      }
    })
    .catch(() => {
      state.markVideoAsErrored(videoId)
      setTimeout(() => state.clearVideoError(videoId), ERROR_DISPLAY_MS)
    })
}

export const removeVideoFromWatchLater = (videoId: string) => {
  const state = useWatchLaterStore.getState()
  const { ytData } = state
  const playlistId = parsePlaylistId(
    state.targetPlaylistId || DEFAULT_PLAYLIST_ID,
  )

  if (!ytData) return
  if (
    !state.addedVideoIds.has(videoId) ||
    state.pendingVideoIds.has(videoId) ||
    state.erroredVideoIds.has(videoId)
  ) {
    return
  }

  state.markVideoAsPending(videoId)

  removeFromPlaylist(ytData, videoId, playlistId)
    .then(() => {
      state.markVideoAsRemoved(videoId)
    })
    .catch(() => {
      state.markVideoAsErrored(videoId)
      setTimeout(() => state.clearVideoError(videoId), ERROR_DISPLAY_MS)
    })
}

export const toggleVideoInWatchLater = (element: Element, videoId: string) => {
  const { addedVideoIds } = useWatchLaterStore.getState()

  if (addedVideoIds.has(videoId)) {
    removeVideoFromWatchLater(videoId)
  } else {
    addVideoToWatchLater(element, videoId)
  }
}
