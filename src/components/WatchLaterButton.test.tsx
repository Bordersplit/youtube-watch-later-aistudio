import { act, fireEvent, render } from '@testing-library/react'
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import WatchLaterButton, {
  NAVIGATION_RECOVERY_MS,
  registerGlobalNavigationHandlers,
} from '~/components/WatchLaterButton'
import type { Settings, YTData } from '~/interfaces'
import { useWatchLaterStore } from '~/store'
import { ButtonOpacity, ButtonPosition, ButtonVisibility } from '~/types'

const addVideoToWatchLater = vi.fn()
const removeVideoFromWatchLater = vi.fn()
const getSettings = vi.fn<() => Promise<Settings>>()

vi.mock('~/helpers/add-video', () => ({
  addVideoToWatchLater: (...args: unknown[]) => addVideoToWatchLater(...args),
  removeVideoFromWatchLater: (...args: unknown[]) =>
    removeVideoFromWatchLater(...args),
}))

vi.mock('~/helpers/system', () => ({
  getSettings: () => getSettings(),
}))

vi.mock('~/hooks/useButtonLabels', () => ({
  default: () => ({
    add: 'Add to Watch Later',
    adding: 'Adding to Watch Later...',
    added: 'Added to Watch Later!',
    remove: 'Remove from Watch Later',
    error: 'Could not add to Watch Later.',
  }),
}))

const ytData: YTData = {
  authUser: '0',
  clientTheme: 'USER_INTERFACE_THEME_DARK',
  clientVersion: '2.20260101.00.00',
  loggedIn: true,
  pageId: null,
  visitorId: 'visitor-123',
}

const defaultSettings: Settings = {
  buttonOpacity: ButtonOpacity.Full,
  buttonPositionEndscreen: ButtonPosition.TopLeft,
  buttonPositionEndscreenModern: ButtonPosition.TopLeft,
  buttonPositionNotification: ButtonPosition.TopLeft,
  buttonPositionPlaylist: ButtonPosition.TopLeft,
  buttonPositionSidebar: ButtonPosition.TopLeft,
  buttonPositionThumbnail: ButtonPosition.TopLeft,
  buttonVisibility: ButtonVisibility.Always,
  fullThumbnailModifier: 'alt',
  fullThumbnailTrigger: false,
  loggingEnabled: false,
  markNotificationsAsRead: true,
  targetPlaylistId: 'WL',
}

const createVideoCard = (videoId = 'abc123') => {
  const card = document.createElement('ytd-rich-item-renderer')
  const anchor = document.createElement('a')
  anchor.href = `https://www.youtube.com/watch?v=${videoId}`
  card.appendChild(anchor)
  document.body.appendChild(card)
  return card
}

beforeEach(() => {
  addVideoToWatchLater.mockReset()
  removeVideoFromWatchLater.mockReset()
  getSettings.mockResolvedValue(defaultSettings)
  useWatchLaterStore.setState({
    ytData,
    url: 'https://www.youtube.com/',
    enabled: true,
    targetPlaylistId: 'WL',
    latestElementRef: null,
    videoPreviewIsHovered: false,
    addedVideoIds: new Set(),
    pendingVideoIds: new Set(),
    erroredVideoIds: new Set(),
  })
})

afterEach(() => {
  vi.useRealTimers()
  document.body.innerHTML = ''
})

describe('WatchLaterButton', () => {
  it('initializes hover state on mount when element.matches(":hover") is true', async () => {
    getSettings.mockResolvedValue({
      ...defaultSettings,
      buttonVisibility: ButtonVisibility.Hover,
    })

    const card = createVideoCard('hover123')
    card.matches = ((selector: string) =>
      selector === ':hover') as unknown as Element['matches']

    const { container } = render(
      <WatchLaterButton anchor={{ element: card, type: 'overlay' }} />,
    )

    await act(async () => {
      await Promise.resolve()
    })

    const button = container.querySelector('button.watch-later-btn')
    expect(button).not.toBeNull()
    expect(useWatchLaterStore.getState().latestElementRef).toBe(card)
  })

  it('triggers removeVideoFromWatchLater and shows remove label when clicked in Success state', async () => {
    useWatchLaterStore.setState({
      addedVideoIds: new Set(['undo123']),
    })

    const card = createVideoCard('undo123')

    const { container } = render(
      <WatchLaterButton anchor={{ element: card, type: 'overlay' }} />,
    )

    await act(async () => {
      await Promise.resolve()
    })

    const button = container.querySelector(
      'button.watch-later-btn',
    ) as HTMLButtonElement | null
    expect(button).not.toBeNull()
    expect(button).toHaveClass('success')
    expect(button?.disabled).toBe(false)
    expect(button).toHaveAttribute('aria-label', 'Remove from Watch Later')

    if (button) {
      fireEvent.click(button)
    }

    expect(removeVideoFromWatchLater).toHaveBeenCalledWith('undo123')
    expect(addVideoToWatchLater).not.toHaveBeenCalled()
  })

  it('stays green after adding until the cursor leaves the button, then enables can-remove with cross icon', async () => {
    const card = createVideoCard('rehover123')

    const { container } = render(
      <WatchLaterButton anchor={{ element: card, type: 'overlay' }} />,
    )

    await act(async () => {
      await Promise.resolve()
    })

    const button = container.querySelector(
      'button.watch-later-btn',
    ) as HTMLButtonElement
    expect(button).not.toBeNull()

    // Simulate pointer staying over the button during and right after clicking Add
    button.matches = ((selector: string) =>
      selector === ':hover') as unknown as Element['matches']

    fireEvent.mouseEnter(button)
    fireEvent.click(button)
    expect(addVideoToWatchLater).toHaveBeenCalledWith(card, 'rehover123')

    act(() => {
      useWatchLaterStore.setState({
        addedVideoIds: new Set(['rehover123']),
      })
    })

    // While cursor has not left the button yet, it stays green (no .can-remove)
    expect(button).toHaveClass('success')
    expect(button).not.toHaveClass('can-remove')
    expect(button).toHaveAttribute('aria-label', 'Added to Watch Later!')
    expect(button.querySelector('.icon-check')).not.toBeNull()
    expect(button.querySelector('.icon-remove')).not.toBeNull()

    // Accidental click before moving the mouse off does not remove the video
    fireEvent.click(button)
    expect(removeVideoFromWatchLater).not.toHaveBeenCalled()

    // Once the user moves the mouse off the button, .can-remove is armed
    fireEvent.mouseLeave(button)
    expect(button).toHaveClass('can-remove')
    expect(button).toHaveAttribute('aria-label', 'Remove from Watch Later')

    // Hovering and clicking again now removes the video
    fireEvent.mouseEnter(button)
    fireEvent.click(button)
    expect(removeVideoFromWatchLater).toHaveBeenCalledWith('rehover123')
  })

  it('recovers enabled state after NAVIGATION_RECOVERY_MS when ytwl-yt-nav-finish does not fire', async () => {
    vi.useFakeTimers()
    registerGlobalNavigationHandlers()

    window.dispatchEvent(new CustomEvent('ytwl-yt-nav-start'))
    expect(useWatchLaterStore.getState().enabled).toBe(false)

    await vi.advanceTimersByTimeAsync(NAVIGATION_RECOVERY_MS - 100)
    expect(useWatchLaterStore.getState().enabled).toBe(false)

    await vi.advanceTimersByTimeAsync(100)
    expect(useWatchLaterStore.getState().enabled).toBe(true)
  })
})
