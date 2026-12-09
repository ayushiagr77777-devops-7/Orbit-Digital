import type { Category } from '../domain';

// Invented brands and original copy. Prices are in rupees here and stored as paise.
export interface SeedProduct {
  sku: string;
  category: Category;
  name: string;
  imageKey: string;
  mrp: number;
  salePrice: number;
  stock: number;
  doorbuster: boolean;
  highlights: string[];
  description: string;
  isTest?: boolean;
}

export const CATALOGUE: SeedProduct[] = [
  {
    sku: 'PHN-PXP15',
    category: 'SMARTPHONES',
    name: 'Pixelon Pro 15',
    imageKey: 'phone',
    mrp: 89999,
    salePrice: 54999,
    stock: 50,
    doorbuster: true,
    highlights: [
      '6.7-inch 120Hz AMOLED display',
      '50MP triple camera with night mode',
      '5000mAh battery with 80W fast charging',
      '12GB RAM and 256GB storage',
    ],
    description:
      'The flagship of the Pixelon range. A bright, smooth AMOLED screen, a camera that holds up in low light, and a battery that comfortably lasts a full day of heavy use.',
  },
  {
    sku: 'PHN-NX12',
    category: 'SMARTPHONES',
    name: 'Nova X12 5G',
    imageKey: 'phone',
    mrp: 64999,
    salePrice: 44999,
    stock: 150,
    doorbuster: false,
    highlights: [
      '6.5-inch 120Hz OLED display',
      '64MP main camera with stabilisation',
      '5G with dual SIM support',
      '8GB RAM and 128GB storage',
    ],
    description:
      'A fast, well balanced 5G phone for people who want a great screen and camera without paying flagship prices.',
  },
  {
    sku: 'PHN-NLITE',
    category: 'SMARTPHONES',
    name: 'Nova Lite 5G',
    imageKey: 'phone',
    mrp: 24999,
    salePrice: 16999,
    stock: 300,
    doorbuster: false,
    highlights: [
      '6.6-inch 90Hz display',
      '50MP dual camera',
      '5000mAh battery, two-day usage',
      '6GB RAM and 128GB storage',
    ],
    description:
      'An everyday 5G phone with a big battery and a clean, quick interface. Built for students and first-time smartphone buyers.',
  },
  {
    sku: 'LAP-AERO14',
    category: 'LAPTOPS',
    name: 'AeroBook 14 Ultrabook',
    imageKey: 'laptop',
    mrp: 89990,
    salePrice: 62990,
    stock: 80,
    doorbuster: false,
    highlights: [
      '14-inch 2.8K display, 100% sRGB',
      '1.2 kg aluminium body',
      '16GB RAM and 512GB SSD',
      'Up to 14 hours of battery life',
    ],
    description:
      'A light, sturdy ultrabook for work on the move. Quiet under load, great to type on, and slim enough to forget in your bag.',
  },
  {
    sku: 'LAP-TG15',
    category: 'LAPTOPS',
    name: 'Titan G15 Gaming Laptop',
    imageKey: 'laptop',
    mrp: 124990,
    salePrice: 89990,
    stock: 60,
    doorbuster: false,
    highlights: [
      '15.6-inch 165Hz display',
      'Dedicated gaming graphics card',
      '16GB RAM and 1TB SSD',
      'Dual-fan cooling with per-key lighting',
    ],
    description:
      'Serious frame rates in a laptop you can carry. The cooling system keeps clocks high through long sessions.',
  },
  {
    sku: 'TV-V55',
    category: 'TVS',
    name: 'Vista 55" 4K Smart TV',
    imageKey: 'tv',
    mrp: 49990,
    salePrice: 27990,
    stock: 40,
    doorbuster: true,
    highlights: [
      '55-inch 4K Ultra HD panel',
      'HDR10 with local dimming',
      'Built-in streaming apps and voice remote',
      '30W stereo speakers',
    ],
    description:
      'A sharp, bright 4K television for the living room, with all the popular streaming apps one tap away.',
  },
  {
    sku: 'TV-V65OLED',
    category: 'TVS',
    name: 'Vista 65" OLED TV',
    imageKey: 'tv',
    mrp: 169990,
    salePrice: 119990,
    stock: 30,
    doorbuster: false,
    highlights: [
      '65-inch self-lit OLED panel',
      'Perfect blacks and 120Hz refresh',
      'Dolby Vision and Dolby Atmos',
      'Four HDMI 2.1 ports for consoles',
    ],
    description:
      'Film-grade picture quality with deep blacks and rich colour. Gaming ready, with fast response and low input lag.',
  },
  {
    sku: 'AUD-PBPRO',
    category: 'AUDIO',
    name: 'PulseBuds Pro earbuds',
    imageKey: 'earbuds',
    mrp: 9999,
    salePrice: 3999,
    stock: 500,
    doorbuster: false,
    highlights: [
      'Active noise cancellation',
      '32 hours total playback with case',
      'IPX5 sweat and splash resistance',
      'Low-latency mode for gaming',
    ],
    description:
      'Comfortable true wireless earbuds with strong bass and noise cancellation that handles a busy commute.',
  },
  {
    sku: 'AUD-QMAX',
    category: 'AUDIO',
    name: 'QuietMax ANC headphones',
    imageKey: 'headphones',
    mrp: 24990,
    salePrice: 14990,
    stock: 120,
    doorbuster: false,
    highlights: [
      'Hybrid active noise cancellation',
      '40mm drivers with deep bass',
      '50 hours of battery life',
      'Foldable design with carry case',
    ],
    description:
      'Over-ear headphones that quiet the world down. Soft ear cushions make long listening sessions easy.',
  },
  {
    sku: 'AUD-BASS',
    category: 'AUDIO',
    name: 'BassBox portable speaker',
    imageKey: 'speaker',
    mrp: 6999,
    salePrice: 2999,
    stock: 250,
    doorbuster: false,
    highlights: [
      '20W output with passive bass radiator',
      'IP67 dust and water protection',
      '12 hours of playtime',
      'Pair two speakers for stereo',
    ],
    description:
      'A tough little speaker that fills a room, survives the rain, and fits in a backpack pocket.',
  },
  {
    sku: 'GAM-PV5',
    category: 'GAMING',
    name: 'PlayVerse 5 console',
    imageKey: 'console',
    mrp: 49990,
    salePrice: 44990,
    stock: 100,
    doorbuster: false,
    highlights: [
      'Ultra-fast SSD with near-instant loading',
      'Up to 4K at 120 frames per second',
      '825GB storage',
      'Includes one wireless controller',
    ],
    description:
      'Next generation console gaming with short load times and smooth visuals on any 4K television.',
  },
  {
    sku: 'GAM-PROPAD',
    category: 'GAMING',
    name: 'ProPad wireless controller',
    imageKey: 'controller',
    mrp: 5990,
    salePrice: 3990,
    stock: 400,
    doorbuster: false,
    highlights: [
      'Low-latency wireless connection',
      'Textured grips and responsive triggers',
      '30 hours of battery life',
      'Works with console, PC and mobile',
    ],
    description:
      'A comfortable controller with precise sticks and long battery life, ready for every platform you play on.',
  },
  {
    sku: 'WRB-FITP',
    category: 'WEARABLES',
    name: 'FitPulse smartwatch',
    imageKey: 'watch',
    mrp: 19999,
    salePrice: 9999,
    stock: 200,
    doorbuster: false,
    highlights: [
      '1.4-inch AMOLED always-on display',
      'Heart rate, SpO2 and sleep tracking',
      'Built-in GPS with 100+ sport modes',
      '10 days of battery life',
    ],
    description:
      'A good-looking smartwatch that tracks workouts and sleep, shows your notifications, and lasts over a week.',
  },
  {
    sku: 'WRB-STEP',
    category: 'WEARABLES',
    name: 'StepBand fitness tracker',
    imageKey: 'band',
    mrp: 4999,
    salePrice: 1999,
    stock: 350,
    doorbuster: false,
    highlights: [
      '1.1-inch colour display',
      'Step, heart rate and sleep tracking',
      '14 days of battery life',
      '5ATM water resistance',
    ],
    description:
      'A slim, simple fitness band for steps, sleep and heart rate. Charge it twice a month and forget about it.',
  },
  {
    sku: 'SMH-ECHO',
    category: 'SMART_HOME',
    name: 'HomeEcho smart speaker',
    imageKey: 'smart-speaker',
    mrp: 4999,
    salePrice: 1499,
    stock: 500,
    doorbuster: true,
    highlights: [
      'Voice control in English and Hindi',
      'Room-filling 360 degree sound',
      'Controls compatible lights and plugs',
      'Mute switch for privacy',
    ],
    description:
      'Ask for music, set timers, and control your smart home by voice. A friendly first step into a connected home.',
  },
  {
    sku: 'SMH-CAM',
    category: 'SMART_HOME',
    name: 'SafeCam indoor camera',
    imageKey: 'camera',
    mrp: 3999,
    salePrice: 1799,
    stock: 300,
    doorbuster: false,
    highlights: [
      '1080p video with night vision',
      'Motion alerts to your phone',
      'Two-way talk',
      'Pan and tilt, 360 degree coverage',
    ],
    description:
      'Keep an eye on home from your phone. Clear day and night video with alerts when something moves.',
  },
  {
    sku: 'SMH-LUMA',
    category: 'SMART_HOME',
    name: 'LumaBulb smart bulbs (4-pack)',
    imageKey: 'bulb',
    mrp: 2999,
    salePrice: 1299,
    stock: 600,
    doorbuster: false,
    highlights: [
      '16 million colours and warm to cool white',
      'Control from phone or voice',
      'Schedules and sunrise wake-up',
      '9W, equal to a 60W bulb',
    ],
    description:
      'Four colour smart bulbs that fit standard holders. Set the mood, schedule the lights, and save energy.',
  },
  {
    sku: 'ACC-CHG65',
    category: 'ACCESSORIES',
    name: 'ChargeMax 65W charger',
    imageKey: 'charger',
    mrp: 2499,
    salePrice: 1299,
    stock: 800,
    doorbuster: false,
    highlights: [
      '65W fast charging for phones and laptops',
      'Two USB-C ports and one USB-A',
      'Compact gallium design',
      'Over-heat and surge protection',
    ],
    description:
      'One small charger for your phone, tablet and laptop. Charges fast and stays cool.',
  },
  {
    sku: 'ACC-PWR20',
    category: 'ACCESSORIES',
    name: 'PowerCore 20K power bank',
    imageKey: 'power-bank',
    mrp: 2999,
    salePrice: 1499,
    stock: 500,
    doorbuster: false,
    highlights: [
      '20,000mAh capacity, about four phone charges',
      '22.5W fast charging',
      'Charges three devices at once',
      'Digital battery percentage display',
    ],
    description:
      'A big-capacity power bank for long days and longer trips, with fast charging and a clear battery display.',
  },
  // Hidden product for deployment smoke tests (fixed id: SMOKE_TEST_PRODUCT_ID). Never listed, reported or counted.
  {
    sku: 'TEST-SMOKE',
    category: 'ACCESSORIES',
    name: 'Smoke test item',
    imageKey: 'generic',
    mrp: 100,
    salePrice: 100,
    stock: 1_000_000,
    doorbuster: false,
    isTest: true,
    highlights: ['Internal test item'],
    description: 'Used only by automated deployment checks.',
  },
];

/** Fixed id of the hidden TEST-SMOKE product, used by scripts/smoke-deployed.sh. */
export const SMOKE_TEST_PRODUCT_ID = '00000000-0000-4000-8000-00000000500e';
