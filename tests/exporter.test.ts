import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { stripUnsupportedGradientColorSpace } from '../utils/exporter';

describe('stripUnsupportedGradientColorSpace', () => {
  it('strips leading "in oklab," from Tailwind v4 gradients', () => {
    assert.equal(
      stripUnsupportedGradientColorSpace('linear-gradient(in oklab, rgb(15, 23, 42) 0%, rgb(0, 0, 0) 100%)'),
      'linear-gradient(rgb(15, 23, 42) 0%, rgb(0, 0, 0) 100%)'
    );
  });

  it('strips directional "in oklab" and "in oklch longer hue"', () => {
    assert.equal(
      stripUnsupportedGradientColorSpace('linear-gradient(to bottom in oklab, rgb(15, 23, 42) 0%, rgb(2, 6, 23) 100%)'),
      'linear-gradient(to bottom, rgb(15, 23, 42) 0%, rgb(2, 6, 23) 100%)'
    );
    assert.equal(
      stripUnsupportedGradientColorSpace('linear-gradient(180deg in oklch longer hue, rgb(16, 185, 129), rgb(2, 44, 34))'),
      'linear-gradient(180deg, rgb(16, 185, 129), rgb(2, 44, 34))'
    );
    assert.equal(
      stripUnsupportedGradientColorSpace('radial-gradient(circle in oklab, rgba(0, 0, 0, 0.2), rgb(0, 0, 0))'),
      'radial-gradient(circle, rgba(0, 0, 0, 0.2), rgb(0, 0, 0))'
    );
  });

  it('leaves standard gradients and non-gradient values untouched', () => {
    const std = 'linear-gradient(to bottom, rgba(0, 0, 0, 0.15), rgba(0, 0, 0, 0.85))';
    assert.equal(stripUnsupportedGradientColorSpace(std), std);
    assert.equal(stripUnsupportedGradientColorSpace('none'), 'none');
    assert.equal(stripUnsupportedGradientColorSpace(''), '');
  });
});
