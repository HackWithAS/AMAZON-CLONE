// Sample inventory for the learning demo. Prices are integer minor units (cents).
export const categories = [
  { id: 'gaming', label: 'Gaming', image: 'box1_image.jpg' },
  { id: 'kitchen', label: 'Kitchen', image: 'box2_image.jpg' },
  { id: 'toys', label: 'Toys', image: 'box3_image.jpg' },
];

export const catalog = [
  { id: 'controller', name: 'Wireless game controller', category: 'gaming', price: 3999, rating: 4.6, icon: '🎮', detail: 'Textured grips and rechargeable battery' },
  { id: 'headset', name: 'Gaming headset', category: 'gaming', price: 2999, rating: 4.4, icon: '🎧', detail: 'Adjustable microphone and padded earcups' },
  { id: 'keyboard', name: 'Mechanical keyboard', category: 'gaming', price: 5999, rating: 4.8, icon: '⌨️', detail: 'Compact layout with tactile switches' },
  { id: 'mouse', name: 'Precision gaming mouse', category: 'gaming', price: 2499, rating: 4.5, icon: '🖱️', detail: 'Lightweight body and adjustable sensitivity' },
  { id: 'blender', name: 'Personal blender', category: 'kitchen', price: 3499, rating: 4.7, icon: '🥤', detail: 'Compact jug for smoothies and shakes' },
  { id: 'kettle', name: 'Electric kettle', category: 'kitchen', price: 2199, rating: 4.3, icon: '🫖', detail: 'Stainless steel jug with auto shutoff' },
  { id: 'mixing-bowl', name: 'Mixing bowl set', category: 'kitchen', price: 1899, rating: 4.6, icon: '🥣', detail: 'Three nesting bowls for easy storage' },
  { id: 'toaster', name: 'Two-slice toaster', category: 'kitchen', price: 2799, rating: 4.2, icon: '🍞', detail: 'Six browning levels and crumb tray' },
  { id: 'blocks', name: 'Building blocks set', category: 'toys', price: 2499, rating: 4.8, icon: '🧱', detail: 'Colorful interlocking pieces' },
  { id: 'puzzle', name: 'Jigsaw puzzle', category: 'toys', price: 1299, rating: 4.5, icon: '🧩', detail: '500 pieces with landscape artwork' },
  { id: 'teddy', name: 'Soft teddy bear', category: 'toys', price: 1599, rating: 4.7, icon: '🧸', detail: 'A small cuddly plush companion' },
  { id: 'car', name: 'Mini racing car set', category: 'toys', price: 1999, rating: 4.4, icon: '🏎️', detail: 'Four colorful push-along race cars' },
];
