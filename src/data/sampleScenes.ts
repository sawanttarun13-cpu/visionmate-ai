import type { SampleScene } from '../types/vision';

export const SAMPLE_SCENES: ReadonlyArray<SampleScene> = [
  {
    id: 'living-room',
    title: 'Living Room & Coffee Table',
    description:
      'Test Scene Description (Brief, Detailed, Key Objects), Find Object (blue water bottle, tote bag), or follow-up questions.',
    recommendedMode: 'scene_description',
    suggestedTarget: 'blue water bottle',
    imageUrl: '/src/assets/images/sample_living_room_1795405533014.jpg',
    alt: 'Living room with a charcoal sofa, wooden coffee table holding a blue water bottle and notebook, leather tote bag on the floor, and an open wooden doorway on the right.',
  },
  {
    id: 'cafe-sign',
    title: 'Cafe Counter Menu Sign',
    description:
      'Test Read Text (OCR) to hear printed headings, opening hours, item prices, and pickup instructions.',
    recommendedMode: 'read_text',
    imageUrl: '/src/assets/images/sample_cafe_sign_1795405596116.jpg',
    alt: 'Printed Morning Roast Cafe counter sign displaying opening hours, espresso, oat latte, and croissant prices, and order pickup instructions.',
  },
  {
    id: 'hallway-hazard',
    title: 'Hallway Steps & Obstacles',
    description:
      'Test Safety Scan to detect visible steps, a wet floor warning cone, and a backpack sitting on the corridor floor.',
    recommendedMode: 'safety_scan',
    imageUrl: '/src/assets/images/sample_hallway_hazard_1795405535767.jpg',
    alt: 'Indoor corridor approaching three concrete steps with a yellow wet floor caution cone on the left and a dark backpack on the floor to the right.',
  },
];
