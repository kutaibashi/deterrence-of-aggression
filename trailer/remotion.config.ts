// crafting-motion defaults. Measured on this machine: chrome-for-testing + angle renders WebGL on the
// NVIDIA GPU; 'vulkan' falls back to software. Colour: always bt709 + png (v4 defaults to BT.601).
import { Config } from '@remotion/cli/config';

Config.setEntryPoint('src/index.ts');
Config.setChromeMode('chrome-for-testing');
Config.setChromiumOpenGlRenderer('angle');
Config.setVideoImageFormat('png');
Config.setColorSpace('bt709');
Config.setPixelFormat('yuv420p');
Config.setCodec('h264');
Config.setCrf(16);
Config.setX264Preset('slow');
