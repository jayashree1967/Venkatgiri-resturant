import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

function getClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('Gemini API key is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export interface DishRecommendationInput {
  cartItemNames: string[];
  availableMenu: Array<{ id: number; name: string; category: string; price: number; spiceLevel: string }>;
  preference?: string;
  language?: string;
}

export async function getAiDishRecommendations(input: DishRecommendationInput) {
  const ai = getClient();
  const menuList = input.availableMenu
    .slice(0, 60)
    .map((m) => `[ID:${m.id}] ${m.name} (${m.category}, ₹${m.price}, Spice:${m.spiceLevel})`)
    .join('\n');

  const prompt = `You are the culinary host at Venkatgiri Restaurant in Kalaburagi (Gulbarga), Karnataka (Pure Vegetarian North Indian, South Indian, Chinese, Biryani).
Current cart items: ${input.cartItemNames.length > 0 ? input.cartItemNames.join(', ') : 'None yet'}.
Guest preference: ${input.preference || 'Balanced vegetarian meal'}.
Preferred language for reasoning: ${input.language || 'English'}.

Available menu items (ONLY recommend exact IDs and names from this list):
${menuList}

Return 3 dish recommendations or complementary upsell pairings (e.g. bread for a curry, starter or beverage for a main) and 1 intelligent combo idea.`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          recommendations: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                menuItemId: { type: Type.INTEGER },
                name: { type: Type.STRING },
                reason: { type: Type.STRING },
                pairingTag: { type: Type.STRING },
              },
              required: ['menuItemId', 'name', 'reason', 'pairingTag'],
            },
          },
          comboIdea: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              description: { type: Type.STRING },
              itemIds: { type: Type.ARRAY, items: { type: Type.INTEGER } },
            },
            required: ['title', 'description', 'itemIds'],
          },
        },
        required: ['recommendations', 'comboIdea'],
      },
    },
  });

  const text = (response.text || '{}').trim();
  return JSON.parse(text);
}

export interface OperationalInsightsInput {
  totalOrders: number;
  totalRevenue: number;
  topDishes: Array<{ name: string; quantity: number; revenue: number }>;
  lowStockItems: Array<{ name: string; currentStock: number; reorderLevel: number; unit: string }>;
  activeTableCount: number;
  totalTableCount: number;
  wastageCount: number;
}

export async function getAiOperationalInsights(input: OperationalInsightsInput) {
  const ai = getClient();
  const prompt = `You are a restaurant operations analyst for Venkatgiri Restaurant in Kalaburagi, Karnataka.
Analyze ONLY the verified operational metrics provided below and produce structured forecasts and actionable recommendations. Clearly acknowledge when order volume is still building.

Verified Operational Snapshot:
- Total Orders Recorded: ${input.totalOrders}
- Total Verified Revenue: ₹${input.totalRevenue}
- Active Tables: ${input.activeTableCount} / ${input.totalTableCount}
- Top Ordered Dishes: ${input.topDishes.map((d) => `${d.name} (${d.quantity} sold, ₹${d.revenue})`).join(', ') || 'No orders yet'}
- Low Stock Ingredients: ${input.lowStockItems.map((i) => `${i.name}: ${i.currentStock}/${i.reorderLevel} ${i.unit}`).join(', ') || 'All nominal'}
- Recorded Wastage Incidents: ${input.wastageCount}

Provide:
1. Demand forecast note for next service window (breakfast/lunch/dinner in Kalaburagi).
2. Peak-hour staffing recommendation.
3. Ingredient replenishment & wastage reduction advice.
4. Smart upsell / combo promotion suggestion.`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          demandForecast: { type: Type.STRING },
          peakHourPrediction: { type: Type.STRING },
          inventoryAdvice: { type: Type.STRING },
          upsellStrategy: { type: Type.STRING },
          actionItems: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
        required: ['demandForecast', 'peakHourPrediction', 'inventoryAdvice', 'upsellStrategy', 'actionItems'],
      },
    },
  });

  const text = (response.text || '{}').trim();
  return JSON.parse(text);
}
