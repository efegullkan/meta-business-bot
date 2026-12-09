/**
 * Starter rules created on first run. Keywords cover English and Turkish so the
 * bot is useful out of the box; edit them from the dashboard.
 */
export const DEFAULT_RULES = [
  {
    name: 'Greeting',
    priority: 0,
    matchType: 'any',
    keywords: ['hi', 'hello', 'hey', 'good morning', 'merhaba', 'selam', 'iyi günler'],
    responses: [
      'Hi {name}! 👋 How can we help you today?',
      'Hello {name}! Thanks for reaching out — what can we do for you?',
    ],
    channels: [],
  },
  {
    name: 'Pricing',
    priority: 10,
    matchType: 'any',
    keywords: ['price', 'pricing', 'how much', 'cost', 'fiyat', 'ücret', 'ne kadar'],
    responses: ['Thanks for your interest, {name}! Send us a DM and we will share all the pricing details. 💬'],
    channels: ['instagram_comment', 'facebook_comment'],
  },
  {
    name: 'Pricing (DM)',
    priority: 10,
    matchType: 'any',
    keywords: ['price', 'pricing', 'how much', 'cost', 'fiyat', 'ücret', 'ne kadar'],
    responses: ['Our prices depend on the product and quantity. Tell us what you are looking for and we will send you an exact quote. 🙂'],
    channels: ['instagram_dm', 'messenger'],
  },
  {
    name: 'Shipping',
    // Above "Pricing" so "how much is shipping?" / "kargo ne kadar sürer?" get the shipping answer.
    priority: 15,
    matchType: 'any',
    keywords: ['ship', 'shipping', 'delivery', 'track my order', 'kargo', 'teslimat'],
    responses: ['Orders usually ship within 1–2 business days. If you share your order number, we will check the status for you.'],
    channels: [],
  },
  {
    name: 'Thanks',
    priority: -10,
    matchType: 'any',
    keywords: ['thanks', 'thank you', 'teşekkür', 'teşekkürler', 'sağol', 'sağolun'],
    responses: ["You're welcome! 😊", 'Happy to help — have a great day!'],
    channels: [],
  },
];
