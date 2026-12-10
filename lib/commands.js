// Slash command definition (setup endpoint + tests donara use hoti hai).
export const FARM_COMMAND = {
  name: 'farm',
  description: 'OwO cash farm control (Vercel serverless mode)',
  options: [
    { type: 1, name: 'claim', description: 'Pehli baar apne aap ko owner banao' },
    {
      type: 1,
      name: 'on',
      description: 'Farming start (default: jahan ye command chalai)',
      options: [
        { type: 7, name: 'channel', description: 'Farm channel', required: false },
      ],
    },
    { type: 1, name: 'off', description: 'Farming band' },
    { type: 1, name: 'status', description: 'State, balance, earnings' },
    { type: 1, name: 'test', description: 'Check: OwO tumhare bot ko reply karta hai?' },
    {
      type: 1,
      name: 'collect',
      description: 'Farm hua OwO cash give karo',
      options: [
        { type: 6, name: 'user', description: 'Target (default: owner)', required: false },
        { type: 4, name: 'amount', description: 'Amount (default: pura balance)', required: false, min_value: 1 },
      ],
    },
  ],
};
