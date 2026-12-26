import { describe, expect, it } from 'vitest';
import { getPagedScrollPosition, shouldResetTabScroll } from './tabAutoScroll';

describe('shouldResetTabScroll', () => {
  it('resets when the displayed tab text changes', () => {
    expect(shouldResetTabScroll('old tab', 'new tab')).toBe(true);
  });

  it('does not reset when playback moves inside the same tab text', () => {
    expect(shouldResetTabScroll('same tab', 'same tab')).toBe(false);
  });
});

describe('getPagedScrollPosition', () => {
  it('keeps the current page while the complete active note remains visible', () => {
    const position = getPagedScrollPosition(
      {
        clientHeight: 120,
        clientWidth: 300,
        scrollTop: 30,
        scrollLeft: 200,
        protectedLeftWidth: 36,
        maximumScrollLeft: 900,
      },
      { contentTop: 80, contentLeft: 400, height: 20, width: 10 },
    );

    expect(position).toEqual({ top: 30, left: 200 });
  });

  it('turns the page when the active note crosses the right boundary', () => {
    const position = getPagedScrollPosition(
      {
        clientHeight: 120,
        clientWidth: 300,
        scrollTop: 30,
        scrollLeft: 200,
        protectedLeftWidth: 36,
        maximumScrollLeft: 900,
      },
      { contentTop: 80, contentLeft: 505, height: 20, width: 10 },
    );

    expect(position).toEqual({ top: 30, left: 469 });
  });

  it('turns backward and places the active note after the protected label area', () => {
    const position = getPagedScrollPosition(
      {
        clientHeight: 120,
        clientWidth: 300,
        scrollTop: 30,
        scrollLeft: 200,
        protectedLeftWidth: 36,
        maximumScrollLeft: 900,
      },
      { contentTop: 80, contentLeft: 180, height: 20, width: 10 },
    );

    expect(position).toEqual({ top: 30, left: 144 });
  });

  it('turns when the final character of a multi-digit fret would be clipped', () => {
    const position = getPagedScrollPosition(
      {
        clientHeight: 120,
        clientWidth: 300,
        scrollTop: 30,
        scrollLeft: 200,
        protectedLeftWidth: 36,
        maximumScrollLeft: 900,
      },
      { contentTop: 80, contentLeft: 490, height: 20, width: 20 },
    );

    expect(position).toEqual({ top: 30, left: 454 });
  });

  it('re-evaluates the current page against a resized viewport', () => {
    const target = { contentTop: 80, contentLeft: 460, height: 20, width: 20 };
    const common = {
      clientHeight: 120,
      maximumScrollLeft: 900,
      protectedLeftWidth: 36,
      scrollTop: 30,
      scrollLeft: 200,
    };

    expect(getPagedScrollPosition({ ...common, clientWidth: 300 }, target).left).toBe(200);
    expect(getPagedScrollPosition({ ...common, clientWidth: 270 }, target).left).toBe(424);
  });

  it('keeps existing vertical centering and clamps the final horizontal page', () => {
    const position = getPagedScrollPosition(
      {
        clientHeight: 120,
        clientWidth: 300,
        scrollTop: 0,
        scrollLeft: 600,
        protectedLeftWidth: 36,
        maximumScrollLeft: 700,
      },
      { contentTop: 240, contentLeft: 910, height: 20, width: 20 },
    );

    expect(position).toEqual({ top: 190, left: 700 });
  });
});
