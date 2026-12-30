import { drawSurface, SURFACES } from './surfaces';

/** Kreslí povrchy ve vlastním vlákně, aby hra běžela plynule i na velkých mapách. Každý hotový pošle zvlášť. */
SURFACES.forEach((kind, layer) => {
  const pixels = drawSurface(kind);
  postMessage({ layer, pixels }, { transfer: [pixels.buffer] });
});
