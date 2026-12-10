import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  addToWatchLater,
  API_TIMEOUT_MS,
  removeFromPlaylist,
} from '~/helpers/api'
import type { YTData } from '~/interfaces'

const sendToBackgroundViaRelay = vi.fn()

vi.mock('~/helpers/messaging', () => ({
  sendToBackgroundViaRelay: (...args: unknown[]) =>
    sendToBackgroundViaRelay(...args),
}))

vi.mock('~/helpers/logging', () => ({
  logError: vi.fn(),
  logLine: vi.fn(),
}))

const ytData: YTData = {
  authUser: '0',
  clientTheme: 'USER_INTERFACE_THEME_DARK',
  clientVersion: '2.20260101.00.00',
  loggedIn: true,
  pageId: null,
  visitorId: 'visitor-123',
}

const fetchMock = vi.fn()

beforeEach(() => {
  vi.useFakeTimers()
  sendToBackgroundViaRelay.mockResolvedValue({
    sapisid: 'cookie-secret',
    sapisid1p: 'cookie-1p',
    sapisid3p: 'cookie-3p',
  })
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('addToWatchLater', () => {
  it('sends ACTION_ADD_VIDEO with default WL playlistId', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ status: 'STATUS_SUCCEEDED' }),
    })

    await addToWatchLater(ytData, 'video-123')

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toContain('youtubei/v1/browse/edit_playlist?prettyPrint=false')
    expect(init.signal).toBeInstanceOf(AbortSignal)

    const body = JSON.parse(init.body as string)
    expect(body.playlistId).toBe('WL')
    expect(body.actions).toEqual([
      {
        action: 'ACTION_ADD_VIDEO',
        addedVideoId: 'video-123',
      },
    ])
  })

  it('sends ACTION_ADD_VIDEO with a custom playlistId', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ status: 'STATUS_SUCCEEDED' }),
    })

    await addToWatchLater(ytData, 'video-123', 'PLcustom456')

    const [, init] = fetchMock.mock.calls[0]
    const body = JSON.parse(init.body as string)
    expect(body.playlistId).toBe('PLcustom456')
  })
})

describe('removeFromPlaylist', () => {
  it('sends ACTION_REMOVE_VIDEO_BY_VIDEO_ID with default WL or custom playlistId', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ status: 'STATUS_SUCCEEDED' }),
    })

    await removeFromPlaylist(ytData, 'video-123', 'PLcustom456')

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toContain('youtubei/v1/browse/edit_playlist?prettyPrint=false')

    const body = JSON.parse(init.body as string)
    expect(body.playlistId).toBe('PLcustom456')
    expect(body.actions).toEqual([
      {
        action: 'ACTION_REMOVE_VIDEO_BY_VIDEO_ID',
        removedVideoId: 'video-123',
      },
    ])
  })

  it('throws when response status is not STATUS_SUCCEEDED', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ status: 'STATUS_FAILED' }),
    })

    await expect(removeFromPlaylist(ytData, 'video-123')).rejects.toThrow(
      'Failed to remove video from Watch Later',
    )
  })
})

describe('apiPost timeout', () => {
  it('aborts the fetch request after API_TIMEOUT_MS (15000ms)', async () => {
    fetchMock.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => {
            reject(new DOMException('The operation was aborted.', 'AbortError'))
          })
        }),
    )

    let rejectedError: unknown = null
    const promise = addToWatchLater(ytData, 'video-timeout').catch((err) => {
      rejectedError = err
    })

    await vi.waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1)
    })

    await vi.advanceTimersByTimeAsync(API_TIMEOUT_MS)
    await promise

    expect(rejectedError).toBeInstanceOf(Error)
    expect((rejectedError as Error).message).toBe(
      'Failed to add video to Watch Later',
    )
    const [, init] = fetchMock.mock.calls[0]
    expect((init.signal as AbortSignal).aborted).toBe(true)
  })
})
