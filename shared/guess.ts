// A first guess for something never bought before: its aisle, and the kind of store that sells it. French and English
// words; anything else stays « to sort », and what the person then chooses is remembered (the Product row).
import { productId, type Glyph } from './model.ts';

export type Aisle =
  | 'produce'
  | 'meat'
  | 'dairy'
  | 'bakery'
  | 'pantry'
  | 'frozen'
  | 'drinks'
  | 'household'
  | 'pharmacy'
  | 'hardware'
  | 'electric'
  | 'paint'
  | 'plumbing'
  | 'garden'
  | 'office'
  | 'tech';
const WORDS: Record<Aisle, string> = {
  produce:
    'pomme banane citron lime orange fraise bleuet framboise raisin poire salade laitue tomate concombre carotte oignon ail poireau poivron brocoli celeri champignon epinard courgette avocat persil basilic coriandre gingembre patate apple lemon strawberry blueberry grape pear lettuce tomato cucumber carrot onion garlic leek pepper broccoli celery mushroom spinach zucchini avocado parsley basil cilantro ginger potato',
  meat: 'poulet boeuf porc veau agneau bacon jambon saucisse dinde saumon poisson crevette thon chicken beef pork veal lamb ham sausage turkey salmon fish shrimp steak',
  dairy: 'lait creme beurre fromage yogourt yaourt oeuf margarine milk cream butter cheese yogurt yoghurt egg',
  bakery: 'pain baguette bagel tortilla croissant muffin bread bun',
  pantry:
    'farine sucre sel riz pate spaghetti cereale huile vinaigre moutarde ketchup mayonnaise confiture miel cafe the epice cannelle bouillon haricot lentille pois noix flour sugar salt rice pasta cereal oil vinegar mustard jam honey coffee tea spice cinnamon broth bean lentil chickpea nut chocolat chocolate levure yeast',
  frozen: 'surgele congele glace pizza frozen',
  drinks: 'jus eau biere vin boisson juice water beer wine soda',
  household:
    'savon detergent lessive javel eponge essuie poubelle papier toilette vaisselle nettoyant mouchoir soap laundry bleach sponge towel tissue cleaner garbage',
  pharmacy:
    'shampoing dentifrice brosse deodorant pansement tylenol advil vitamine sirop rasoir shampoo toothpaste toothbrush bandage vitamin razor sunscreen',
  hardware:
    'vis clou marteau tournevis boulon ecrou perceuse meche scie colle planche filtre charniere screw nail hammer screwdriver bolt drill saw glue board filter hinge',
  electric: 'ampoule pile batterie rallonge interrupteur bulb battery batteries extension switch fuse',
  paint: 'peinture pinceau rouleau ruban vernis teinture paint brush roller varnish',
  plumbing: 'robinet tuyau joint siphon silicone faucet pipe gasket',
  garden: 'terre engrais semence pelle rateau soil fertilizer seed shovel rake',
  office: 'cahier crayon stylo feuille enveloppe classeur agrafe efface notebook pencil pen envelope binder staple eraser marker',
  tech: 'cartouche encre imprimante cable chargeur ink printer charger usb',
};
const STORES: Record<Aisle, Glyph[]> = {
  produce: ['fruit', 'food', 'star'],
  meat: ['food', 'star'],
  dairy: ['food', 'star'],
  bakery: ['food', 'star'],
  pantry: ['food', 'star'],
  frozen: ['food', 'star'],
  drinks: ['food', 'star'],
  household: ['star', 'food'],
  pharmacy: ['pill', 'star'],
  hardware: ['tool', 'star'],
  electric: ['tool', 'star'],
  paint: ['tool'],
  plumbing: ['tool'],
  garden: ['tool'],
  office: ['paper', 'star'],
  tech: ['paper', 'star'],
};
const BY_WORD = new Map<string, Aisle>();
for (const [a, words] of Object.entries(WORDS) as [Aisle, string][]) for (const w of words.split(' ')) BY_WORD.set(productId(w), a);

/** The first word known decides (« papier de toilette », « beurre d'arachide »). */
export function guess(name: string): { aisle: Aisle; glyphs: Glyph[] } | null {
  for (const w of productId(name).split(' ')) {
    const a = BY_WORD.get(w);
    if (a) return { aisle: a, glyphs: STORES[a] };
  }
  return null;
}
/** The aisles a new store of this kind starts with, in a usual order. */
export const usualAisles = (g: Glyph): Aisle[] => (Object.keys(STORES) as Aisle[]).filter(a => STORES[a].includes(g));
