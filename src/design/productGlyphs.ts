import { createLucideIcon } from 'lucide-react-native';

// Product outlines use the same 24-unit grid and strokes as the catalog's Lucide icons.
function outline(name:string, d:string) {
  return createLucideIcon(name, [['path', { d, key:'outline' }]]);
}

export const MemoryCard = outline('MemoryCard', 'M6 3h8l4 4v14H6z M9 3v5m3-5v5m3-4v4');
export const FlashDrive = outline('FlashDrive', 'M8 10h8v10a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1z M9 10V3h6v7m-5-4h1m2 0h1m-3 11h2');
export const NetworkSwitch = outline('NetworkSwitch', 'M3 8h18v9H3z M6 11h3v3H6zm5 0h3v3h-3zm5 0h2v3h-2z M5 17v2m14-2v2');
export const HandheldConsole = outline('HandheldConsole', 'M3 7h18v10H3z M8 9h8v6H8z M5.5 10.5v3m-1.5-1.5h3m11 0h1');
export const RacingWheel = outline('RacingWheel', 'M21 12a9 9 0 1 0-18 0 9 9 0 1 0 18 0z M4 10h5l3 2 3-2h5m-8 2v8m-3-10v3h6v-3');

export const Skirt = outline('Skirt', 'M8 3h8l4 16c-5 2-11 2-16 0z M7 7h10m-7 3-1 9m5-9 1 9');
export const Trousers = outline('Trousers', 'M6 3h12l1 18h-5l-2-10-2 10H5z M6 7h12m-6 0v3');
export const Shorts = outline('Shorts', 'M6 5h12l2 13h-6l-2-4-2 4H4z M6 8h12m-6 0v3');
export const Dress = outline('Dress', 'M8 3a4 4 0 0 0 8 0l2 2-2 6 4 9c-5 2-11 2-16 0l4-9-2-6z M8 11h8');
export const ButtonedJacket = outline('ButtonedJacket', 'M8 3 4 6l-2 7 4 1 1-4v11h10V10l1 4 4-1-2-7-4-3-4 5z M12 8v13m2.5-8h.1m-.1 4h.1');
export const Cap = outline('Cap', 'M3 14a7 7 0 0 1 14 0h3a1 1 0 0 1 0 2H3z M10 7v7');
export const Scarf = outline('Scarf', 'M7 4c2-2 8-2 10 0v5c-3 2-7 2-10 0z M14 10v10h4V8m-9 2v7H6V8m8 12v2m4-2v2m-9-5v2m-3-2v2');
export const Glove = outline('Glove', 'M7 21v-4l-3-5a1.5 1.5 0 0 1 2.5-1.5L8 12V5a1 1 0 0 1 2 0v5-7a1 1 0 0 1 2 0v7-6a1 1 0 0 1 2 0v6-4a1 1 0 0 1 2 0v6-2a1.5 1.5 0 0 1 3 0v4l-3 4v3z');
export const Shoe = outline('Shoe', 'M3 15c3 0 4-4 5-7l4 1 2 5 5 1c1 0 2 1 2 3v1H3z M3 17h18m-9-5 2-1');
export const Boot = outline('Boot', 'M6 3h8v11l5 2a2 2 0 0 1 2 2v2H5v-7z M6 7h8m-9 11h16');
export const HighBoot = outline('HighBoot', 'M5 2h9v12l5 2a2 2 0 0 1 2 2v2H5l1-8z M5 5h9m-9 13h16');
export const Sandal = outline('Sandal', 'M3 17c3 0 6-4 9-5 4 0 8 2 9 5v2H3z M9 13l4 4m2-4 3 4m-8-4 2-4 4 1');
export const Slipper = outline('Slipper', 'M3 16c3 0 4-4 8-5h6l4 5v3H3z M3 17h18m-9-6 3 6');
export const Heel = outline('Heel', 'M4 9c5 0 5 6 9 6l6 1 1 3h-8c-3 0-3-2-5-4v4H4z M9 12l-2 3');
export const FlatShoe = outline('FlatShoe', 'M4 14c3 0 4 1 6 1 4 0 5-3 8-3a3 3 0 0 1 3 3v3H3v-2z M3 17h18');
export const Belt = outline('Belt', 'M3 9h18v6H3z M8 8h6v8H8zm3 4h1m4 0h.1m2 0h.1');

export const MakeupTube = outline('MakeupTube', 'M7 3h10l-2 13H9z M9 16h6v5H9z M8 6h8m-5 5h2');
export const Lipstick = outline('Lipstick', 'M8 21h8v-8H8z M10 13V7l4-4v10m-6 4h8');
export const MakeupBrush = outline('MakeupBrush', 'M9 11h6l-1.5 10h-3z M9 11l-2-4a5 4 0 0 1 10 0l-2 4m-3 0V6');
export const Mascara = outline('Mascara', 'M7 13h8v8H7z M11 13V3m-3 1h6m-6 2h6m-6 2h6m-6 2h6');
export const NailPolish = outline('NailPolish', 'M9 3h6v7h3v11H6V10h3z M9 10h6m-5 5h4');
export const PumpBottle = outline('PumpBottle', 'M7 11h10v10H7z M10 11V6h4v5m-2-5V3h6l2 2M5 16h.1');
export const Toothbrush = outline('Toothbrush', 'M3 13h8l2 2h8v3h-9l-3-2H3z M4 13V8m2 5V7m2 6V7m2 6V8');
export const HairDryer = outline('HairDryer', 'M3 7h5l6-2a5 5 0 0 1 5 5 4 4 0 0 1-4 4h-2l1 6h-4l-1-6-6-1z M4 10h4m7-2h2');
export const HairStraightener = outline('HairStraightener', 'm3 7 17 8a2 2 0 0 1-2 3L2 10z M10 3l11 13m-15-7 7 3');
export const HairCurler = outline('HairCurler', 'M3 9h12v4H3z M15 8h6v6h-6z M5 7v2m3 4v2m9-6v1');
export const ElectricShaver = outline('ElectricShaver', 'M7 4h10v5l-2 3v8H9v-8L7 9z M7 7h10m-5 8v2');
export const HairClipper = outline('HairClipper', 'M6 7h12v4l-3 4v5H9v-5l-3-4z M7 7V4m3 3V3m4 4V3m3 4V4m-5 9v2');
export const Epilator = outline('Epilator', 'M7 4h10v6H7z M8 10v8a3 3 0 0 0 3 3h2a3 3 0 0 0 3-3v-8m-6-5v4m4-4v4m-2 5v2');

export const Kettle = outline('Kettle', 'M8 8h8l3 9a2 2 0 0 1-2 3H7a2 2 0 0 1-2-3l3-9z M8 8l-4-3H2l4 8m10-4h3a3 3 0 0 1 0 6m-9-7V5h4v3 M4 21h16');
export const Toaster = outline('Toaster', 'M4 9h16v10H4z M7 9V7a2 2 0 0 1 2-2h5a2 2 0 0 1 2 2v2m1 6h.1m3-3h2');
export const BlenderJug = outline('BlenderJug', 'M6 4h10l-2 12H8z M5 4h12m-1 2h4v5h-5m-7 5h6l2 4H6z M9 10l4 2');
export const FryingPan = outline('FryingPan', 'M3 12h13l-2 5H5z M16 12l5-4m-1-1 1 1-1 1M6 17v2m7-2v2');
export const KitchenKnife = outline('KitchenKnife', 'M3 8h18c-1 4-4 6-9 6H9v3H3z M9 8v6m-3 0h.1');
export const StickVacuum = outline('StickVacuum', 'm14 8 3-5 3 2-4 5z M15 10 8 19m-4-1h7v3H4z M17 5l2 1');
export const RobotVacuum = outline('RobotVacuum', 'M4 13a8 6 0 1 0 16 0 8 6 0 1 0-16 0z M4 13v3a8 6 0 0 0 16 0v-3m-9-2h2m3 7h.1');
export const FrenchPress = outline('FrenchPress', 'M7 9h10v12H7z M6 9h12m-6 0V3m-3 0h6m-6 13h6m2-5h4v6h-4');
export const CoffeeGrinder = outline('CoffeeGrinder', 'M7 10h10v11H7z M7 10a5 4 0 0 1 10 0m-5-4V3h7m-1 0V2m-9 13h6v4H9z');
export const Oven = outline('Oven', 'M4 3h16v18H4z M4 8h16m-13-3h.1m4 0h.1m5 0h.1 M7 11h10v7H7z');
export const Dishwasher = outline('Dishwasher', 'M4 3h16v18H4z M4 8h16m-13-3h.1m4 0h.1 M7 17h10m-9-6a4 4 0 0 0 8 0');
export const Humidifier = outline('Humidifier', 'M5 14h14l1 6H4z M8 14v-2h8v2m-7-4c-3-3 2-4 0-7m4 7c-3-3 2-4 0-7m3 14h.1');
export const Pillow = outline('Pillow', 'M5 6c4 1 10 1 14 0-1 3-1 9 0 12-4-1-10-1-14 0 1-3 1-9 0-12z');
export const Mirror = outline('Mirror', 'M6 9a6 6 0 1 0 12 0 6 6 0 1 0-12 0z M10 15v5h4v-5m-4-5 3-3');
export const Rug = outline('Rug', 'M5 6h14v12H5z M2 8h3m-3 4h3m-3 4h3m14-8h3m-3 4h3m-3 4h3M9 9h6v6H9z');
export const Curtain = outline('Curtain', 'M3 4h18M5 4v16l5-3V4m4 0v13l5 3V4m-7 0v17');

export const WaterBottle = outline('WaterBottle', 'M9 3h6v4l2 3v10a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V10l2-3z M9 6h6m-8 8h10');
export const Helmet = outline('Helmet', 'M3 15v-2a9 9 0 0 1 18 0v2h-5l-4 4H7v-4z M9 15l2 2m1-12v3');
export const Racket = outline('Racket', 'M6 6c-2 2-3 6 0 9s7 2 9 0 3-6 0-9-7-2-9 0z M14 16l5 5 2-2-5-5m-9-4 4 4m-1-6 4 4');
export const Paddle = outline('Paddle', 'M5 6a5 5 0 0 1 7-2l3 3a5 5 0 0 1-2 7l-3 1-4-4z M11 14l6 7 3-3-7-6');
export const Volleyball = outline('Volleyball', 'M21 12a9 9 0 1 0-18 0 9 9 0 1 0 18 0z M12 12c-2-3-3-6-2-9m2 9c3-2 6-2 9-1m-9 1c-1 4-4 6-7 7m5-10c1-2 3-4 6-5m0 7c2 2 3 4 3 7m-9-2c-2 0-5-1-7-3');
export const AirPump = outline('AirPump', 'M7 3h10m-5 0v7M9 10h6v10H9z M6 21h12m-3-7h3c2 0 3 2 3 4v1');
export const Scooter = outline('Scooter', 'M4 19a2 2 0 1 0 4 0 2 2 0 1 0-4 0z M17 19a2 2 0 1 0 4 0 2 2 0 1 0-4 0z M6 17h9l3-2-2-11h-4');
export const BikeSaddle = outline('BikeSaddle', 'M3 8h7l3 3h7v3h-7l-3 2H6z M10 16v4m-3 0h7');

export const Stroller = outline('Stroller', 'M4 10h13a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z M5 10V4a7 7 0 0 1 7 6m5 0 2-5h3M7 15v2m8-2v2m-9.5 2a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0zm8 0a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0z');
export const BabyBottle = outline('BabyBottle', 'M8 9h8v12H8z M8 9V6h2V4a2 2 0 0 1 4 0v2h2v3m-5 3h2m-2 3h2m-2 3h2');
export const Pacifier = outline('Pacifier', 'M7 10h10a2 2 0 0 1 2 2v2H5v-2a2 2 0 0 1 2-2z M10 10V6a2 2 0 0 1 4 0v4m-5 4v2a3 3 0 0 0 6 0v-2');
export const WipePack = outline('WipePack', 'M4 10h16l1 9H3z M8 10l3-6 5 2-2 4m-6 4h8');
export const PetBowl = outline('PetBowl', 'M5 10h14l2 8H3z M8 10v-2h8v2m-4 5h.1');
export const Aquarium = outline('Aquarium', 'M4 5h16v14H4z M4 9c3-2 5 2 8 0s5 2 8 0m-5 5c-3-3-5-2-6 0 1 2 3 3 6 0l2 2v-4z');

export const Saw = outline('Saw', 'M3 10h16l-3 6-2-1-2 1-2-1-2 1-2-1-2 1z M15 10V6h5l1 4');
export const Screwdriver = outline('Screwdriver', 'm4 16 5-5 4 4-5 5a2 2 0 0 1-4-4z M11 13l7-7m-1-1 3-2 1 1-2 3');
export const Pliers = outline('Pliers', 'M7 4v4l2 2-4 8a1.5 1.5 0 0 0 2.6 1.6L12 13l4.4 6.6A1.5 1.5 0 0 0 19 18l-4-8 2-2V4m-8-1v3l1 1h4l1-1V3m-3 7h.1');
export const MeasuringTape = outline('MeasuringTape', 'M4 7h11v8H4z M15 11h6v6h-5m1-5v2m2-2v2m-12-4h5');
export const Stapler = outline('Stapler', 'm4 11 14-5 2 3-14 5z M4 11v6h16v2H4z');
export const Tripod = outline('Tripod', 'M9 4h6v4H9z M12 8v5m-1-3-6 11m8-11 6 11m-7-8v8');
export const SewingMachine = outline('SewingMachine', 'M4 20h16v-3h-4V7h-6v5H6V5h13v12m-8-5v4m-3 1h6');
export const YarnBall = outline('YarnBall', 'M4 12a8 8 0 1 0 16 0 8 8 0 1 0-16 0z M7 7l10 10m-6-12 7 7m-13 0 7 7m5-2c0 3 2 4 5 3');
export const CrochetHook = outline('CrochetHook', 'M5 20 18 7c2-2 0-5-2-4-1 0-2 2-1 3m-7 11 3 3');
export const Faucet = outline('Faucet', 'M3 15h4v-3h10v4h4v-5a3 3 0 0 0-3-3h-5V5m-4 0h8m-4-2v2m5 13-1 2m3-2-1 2');
export const Iron = outline('Iron', 'M3 17c2-4 6-7 13-7h3l2 7v3H3z M8 12V7h8l2 3m-15 7h18');
export const Squeegee = outline('Squeegee', 'M4 5h16v4H4z M10 9h4v10h-4z M6 7h12');

export const Canoe = outline('Canoe', 'M2 13c4 1 7 1 10 1s6 0 10-1l-4 5H6z M4 21c3-2 5 2 8 0s5 2 8 0m-8-7 4-8');
export const Oar = outline('Oar', 'm4 14 4-4 4 4-4 4H4z M10 12l8-8m-2 0 4 4');
export const Board = outline('Board', 'M3 15C6 8 14 4 21 4c-1 7-5 14-12 17L3 18z M6 17 18 7');
export const Snorkel = outline('Snorkel', 'M15 3h3v11a5 5 0 0 1-5 5H7v-3h6a2 2 0 0 0 2-2z M5 16h2m11-9h3');
export const Skateboard = outline('Skateboard', 'M2 9c1 0 2 3 4 3h12c2 0 3-3 4-3m-16 3v3m12-3v3m-14 2a2 2 0 1 0 4 0 2 2 0 1 0-4 0zm12 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0z');
export const RollerSkate = outline('RollerSkate', 'M6 3h7v8l6 2v3H5V9z M5 13h14M7 19h.1m4 0h.1m4 0h.1m4 0h.1');
export const Skis = outline('Skis', 'M4 19 15 4c1-2 4-1 3 1L7 21z M9 19 20 4c1-2 4-1 3 1L12 21z');

export const BlanketGlyph = outline('BlanketGlyph', 'M4 5h16v13H4z M4 15h16m-14 3v3m4-3v3m4-3v3m4-3v3');
export const RollGlyph = outline('RollGlyph', 'M6 7h11a4 4 0 0 1 0 8H6a4 4 0 0 1 0-8zm0 0a4 4 0 0 1 0 8 4 4 0 0 1 0-8zm0 2a2 2 0 0 0 0 4m4 2-4 4h12l3-5');
export const SlingGlyph = outline('SlingGlyph', 'M3 11a3 3 0 0 1 3-3h12a4 4 0 0 1 0 8H7a3 3 0 0 1 0-6h10a2 2 0 1 1 0 4H9');
export const FlipperGlyph = outline('FlipperGlyph', 'M7 3h10v7l4 10H3l4-10z M7 6h10m-7 6-1 4m5-4 1 4');
export const WheelGlyph = outline('WheelGlyph', 'M21 12a9 9 0 1 0-18 0 9 9 0 1 0 18 0z M17 12a5 5 0 1 0-10 0 5 5 0 1 0 10 0z M12 10v4m-2-2h4');
export const DiaperGlyph = outline('DiaperGlyph', 'M4 6h16v6c-3 0-4 2-5 6H9c-1-4-2-6-5-6z M4 9h4m8 0h4');
export const MowerGlyph = outline('MowerGlyph', 'M4 15h13l2-9h2m-16 9 1-4h5l2 4 M3 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0zm10 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0z');
export const PlantPotGlyph = outline('PlantPotGlyph', 'M5 11h14l-2 9H7z M12 11V8m0 1C8 9 6 7 6 4c3 0 6 2 6 5zm0 0c4 0 6-2 6-5-3 0-6 2-6 5z');
export const NeckPillowGlyph = outline('NeckPillowGlyph', 'M3 14V11a9 9 0 0 1 18 0v3a4 4 0 0 1-4 4h-2v-6a3 3 0 0 0-6 0v6H7a4 4 0 0 1-4-4z');
export const ScraperGlyph = outline('ScraperGlyph', 'M4 9h16v7H4z M4 9V6h16v3m-10-1h4m-9 8v3h14v-3');
export const TartTin = outline('TartTin', 'M3 9c0-2 4-4 9-4s9 2 9 4-4 4-9 4-9-2-9-4zm0 0 2 7c1 2 4 3 7 3s6-1 7-3l2-7 M8 13l1 4m7-4-1 4');
export const LifeVestGlyph = outline('LifeVestGlyph', 'm4 8 3-4h2l3 5 3-5h2l3 4v12H4z M12 9v11m-8-7h16m-16 4h16');
export const BucketGlyph = outline('BucketGlyph', 'M4 8h16l-2 12H6z M6 8a6 6 0 0 1 12 0m-9 7h6');
export const MopGlyph = outline('MopGlyph', 'm11 12 5-9m-6 8 4 3-2 3-4-3zm-2 3-4 4 9 3 1-5m-6 1-1 2m4-1-1 2');
