# Colors

The UI has light, dark and night colors, and chooses between them by itself. The goal is a screen that can be read in sunlight and keeps night vision after dark, without anyone changing a setting.

## How it chooses

| What the boat says | Colors |
| --- | --- |
| Day | Light |
| Night, and underway | Night, which is red on black |
| Night, and not underway, or it doesn't say | Dark |
| Neither day nor night | The device's own light or dark preference |

Day or night comes from `environment.displayMode`, which a chartplotter's own display mode sets, and then from `environment.mode`. Whether the boat is underway comes from `navigation.state`: anything but anchored, moored, aground or not under way counts. Values that the AIS standard reserves or leaves undefined say nothing about the boat.

## Choosing for yourself

Settings has Automatic, Light, Dark and Night. The choice is kept in the browser, so a phone and a helm display can differ.

## What it covers

Pages, widgets, forms and notifications all follow the colors. With a background photo, Light and Dark both have white text on dark glass. Night shows no photo. The device's status bar and the window's title bar take the color of the page, or of the top of the photo. On an iPhone or iPad's home screen the photo itself runs under the status bar.

An app opened from Home keeps its own colors, because the UI has no way to tell it which to use.
