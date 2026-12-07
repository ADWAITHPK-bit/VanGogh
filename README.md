# Paintflow

Paintflow is a browser-based image editor inspired by Vincent van Gogh’s *The Starry Night*. Animate the original painting or turn your own photos into painterly images with adjustable swirls and brushwork.

## Getting started

1. Open `index.html` in Chrome or Edge.
2. Explore the built-in *Starry Night* animation, or upload an image using **Choose an image** or drag-and-drop.
3. Adjust the controls, compare **Original** and **Effect**, then select **Download PNG**.

No build step or server is required. The built-in brush style works offline. Optional neural styling requires an internet connection to download the model and processes images in your browser.

## Controls

| Control | What it does |
| --- | --- |
| **Style strength** | Blends an uploaded photo with the painted result. Works independently of turbulence. |
| **Turbulence** | Controls how far the image moves along the currents. |
| **Swirl scale** | Shifts the motion from fine ripples toward broad sweeps. |
| **Stroke detail** | Adjusts fine movement and texture in the strokes. |
| **Detail protection** | Reduces warping near strong edges in uploaded photos. |
| **Animate flow** | Sets the currents in motion. |
| **Use neural style** | Applies Magenta style transfer using *The Starry Night* as the reference. |

![Paintflow preview showing The Starry Night](images/mountain-paintflow.png)

## How it works

Paintflow uses JavaScript, Canvas, and custom WebGL 2 shaders. For uploads, it estimates local stroke directions and builds a flow field from the image. The built-in painting uses a custom flow field that follows the sky’s spirals while keeping the cypress and village anchored.

## Credits

- Vincent van Gogh, *The Starry Night* (1889). [Museum of Modern Art](https://www.moma.org/collection/works/79802)
- Optional neural style transfer powered by [Magenta.js](https://github.com/magenta/magenta-js).
