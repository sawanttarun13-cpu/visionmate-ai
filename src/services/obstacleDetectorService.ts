import type { ObjectDetection } from '@tensorflow-models/coco-ssd';
import type { RawCocoDetection } from '../utils/obstacleRadar';

let cachedModel: ObjectDetection | null = null;
let loadingPromise: Promise<ObjectDetection> | null = null;

/**
 * Lazily loads TensorFlow.js and the lightweight COCO-SSD (lite_mobilenet_v2) model
 * on-device, preferring WebGL with automatic CPU fallback.
 */
export async function loadObstacleDetector(): Promise<ObjectDetection> {
  if (cachedModel) {
    return cachedModel;
  }
  if (loadingPromise) {
    return loadingPromise;
  }

  loadingPromise = (async () => {
    const tf = await import('@tensorflow/tfjs');
    try {
      await tf.setBackend('webgl');
      await tf.ready();
    } catch {
      await tf.setBackend('cpu');
      await tf.ready();
    }

    const cocoSsd = await import('@tensorflow-models/coco-ssd');
    const model = await cocoSsd.load({ base: 'lite_mobilenet_v2' });
    cachedModel = model;
    return model;
  })().catch((err) => {
    loadingPromise = null;
    throw err;
  });

  return loadingPromise;
}

export async function detectObstaclesOnElement(
  model: ObjectDetection,
  element: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  maxNumBoxes = 12,
  minScore = 0.5
): Promise<RawCocoDetection[]> {
  const predictions = await model.detect(element, maxNumBoxes, minScore);
  return predictions.map((p) => ({
    bbox: p.bbox,
    class: p.class,
    score: p.score,
  }));
}
