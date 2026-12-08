// backend/src/routes/chat.js
const express = require('express');
const router = express.Router();
const db = require('../db');
const { GoogleGenAI } = require('@google/genai');
const checkLimit = require('../middleware/checkLimit');

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

// ============================================================================
// 1. ZAMAN VE TARİH YARDIMCISI (Gece 03:00 İstanbul Döngüsü)
// ============================================================================
function getIstanbulDateString() {
  const now = new Date();
  const istanbulTime = new Date(now.getTime() + 3 * 60 * 60 * 1000);
  if (istanbulTime.getUTCHours() < 3) {
    istanbulTime.setUTCDate(istanbulTime.getUTCDate() - 1);
  }
  return istanbulTime.toISOString().split('T')[0];
}

// ============================================================================
// 2. CANLI KİLO TAKİBİ ALGILAYICI ("2 kilo verdim", "58 kiloya düştüm")
// ============================================================================
async function checkAndApplyWeightUpdate(userMessage, userObj) {
  const norm = userMessage
    .replace(/İ/g, 'i')
    .replace(/I/g, 'ı')
    .toLowerCase()
    .replace(/ı/g, 'i')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/,/g, '.');

  const currentWeight = parseFloat(userObj.weight_kg || userObj.weight || 60);
  let newWeight = null;

  const directMatch = norm.match(
    /(?:guncel\s+kilom|kilom|agirligim)?\s*(\d{2,3}(?:\.\d+)?)\s*(?:kiloya\s+(?:dustum|ciktim|ulastim|geldim)|kilo\s+oldum|kiloyum|kg\s+oldum)/i
  );
  if (directMatch) {
    const val = parseFloat(directMatch[1]);
    if (val >= 30 && val <= 250) newWeight = val;
  }

  if (newWeight === null) {
    const diffMatch = norm.match(
      /(\d+(?:\.\d+)?)\s*(?:kilo|kg)\s*(verdim|kaybettim|dustum|aldim|kazandim|ciktim)/i
    );
    if (diffMatch) {
      const diff = parseFloat(diffMatch[1]);
      const action = diffMatch[2];
      if (diff > 0 && diff <= 50) {
        if (['verdim', 'kaybettim', 'dustum'].includes(action)) {
          newWeight = Number((currentWeight - diff).toFixed(1));
        } else {
          newWeight = Number((currentWeight + diff).toFixed(1));
        }
      }
    }
  }

  if (newWeight !== null && newWeight >= 30 && newWeight <= 250) {
    try {
      const updateRes = await db.query(
        `UPDATE users SET weight_kg = $1 WHERE id = $2 RETURNING *`,
        [newWeight, userObj.id]
      );
      if (updateRes.rows.length > 0) {
        return updateRes.rows[0];
      }
    } catch (e) {
      console.error('Kilo güncelleme hatası:', e.message);
    }
  }
  return null;
}

// ============================================================================
// 3. GEMINI 3.8 FLASH STRUCTURED OUTPUT ŞEMASI
// ============================================================================
const CHAT_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    is_food_log: {
      type: 'BOOLEAN',
      description:
        'Kullanıcı yediği veya içtiği bir şeyi günlüğüne kaydetmek istiyorsa true; sadece soru soruyorsa, tavsiye istiyorsa veya kilo güncelliyorsa false.',
    },
    reply: {
      type: 'STRING',
      description:
        'Danışana gösterilecek kısa, samimi ve akıcı Türkçe koçluk/onay mesajı. Makro değerleri uzun paragraflar halinde tekrarlamadan özet mesaj yaz.',
    },
    items: {
      type: 'ARRAY',
      description:
        'is_food_log true ise mesajdaki her bir yiyecek ve içeceğin ayrı ayrı hesaplanmış besin değerleri. is_food_log false ise boş dizi [].',
      items: {
        type: 'OBJECT',
        properties: {
          food_name: {
            type: 'STRING',
            description:
              'Kullanıcının söylediği tekil besin adı ve parantez içinde miktarı. Asla "/" ile kategori gruplaması yapma.',
          },
          calories: {
            type: 'NUMBER',
            description: 'Belirtilen miktar için hesaplanan kalori değeri (kcal).',
          },
          protein_g: {
            type: 'NUMBER',
            description: 'Belirtilen miktar için hesaplanan protein değeri (gram).',
          },
          carbs_g: {
            type: 'NUMBER',
            description: 'Belirtilen miktar için hesaplanan karbonhidrat değeri (gram).',
          },
          fats_g: {
            type: 'NUMBER',
            description: 'Belirtilen miktar için hesaplanan yağ değeri (gram).',
          },
        },
        required: ['food_name', 'calories', 'protein_g', 'carbs_g', 'fats_g'],
      },
    },
  },
  required: ['is_food_log', 'reply', 'items'],
};

function parseStructuredAIResponse(rawText) {
  if (!rawText || typeof rawText !== 'string') return null;

  let cleaned = rawText.trim();
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  }

  try {
    return JSON.parse(cleaned);
  } catch (_) {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end !== -1 && end > start) {
      try {
        return JSON.parse(cleaned.substring(start, end + 1));
      } catch (__) {
        return null;
      }
    }
    return null;
  }
}

function sanitizeItems(rawItems) {
  if (!Array.isArray(rawItems)) return [];
  return rawItems
    .filter((it) => it && typeof it.food_name === 'string' && it.food_name.trim().length > 0)
    .map((it) => {
      let cleanName = it.food_name.trim();
      if (cleanName.includes('/')) {
        const parenMatch = cleanName.match(/(\([^)]+\))$/);
        const firstPart = cleanName.split('/')[0].trim();
        cleanName = parenMatch && !firstPart.includes('(') ? `${firstPart} ${parenMatch[1]}` : firstPart;
      }

      return {
        food_name: cleanName,
        calories: Math.max(0, Math.round(Number(it.calories) || 0)),
        protein_g: Math.max(0, Number((Number(it.protein_g) || 0).toFixed(1))),
        carbs_g: Math.max(0, Number((Number(it.carbs_g) || 0).toFixed(1))),
        fats_g: Math.max(0, Number((Number(it.fats_g) || 0).toFixed(1))),
      };
    });
}

function summarizeLoggedItems(items) {
  if (!items || items.length === 0) return null;
  return {
    food_name: items.map((i) => i.food_name).join(' + '),
    calories: Math.round(items.reduce((sum, i) => sum + i.calories, 0)),
    protein_g: Number(items.reduce((sum, i) => sum + i.protein_g, 0).toFixed(1)),
    carbs_g: Number(items.reduce((sum, i) => sum + i.carbs_g, 0).toFixed(1)),
    fats_g: Number(items.reduce((sum, i) => sum + i.fats_g, 0).toFixed(1)),
  };
}

function buildMacroSummary(items) {
  const total = summarizeLoggedItems(items);
  if (!total) return null;
  return {
    items,
    total: {
      calories: total.calories,
      protein_g: total.protein_g,
      carbs_g: total.carbs_g,
      fats_g: total.fats_g,
    },
  };
}

// ============================================================================
// 4. ANA CHAT ENDPOINT'İ (checkLimit + gemini-3.8-flash Otomatik Analiz)
// ============================================================================
router.post('/', checkLimit, async (req, res) => {
  const message = req.body?.message;
  const targetUserId = Number(req.body?.userId || req.user?.id);

  if (!message || !message.trim()) {
    return res.status(400).json({ error: 'Mesaj boş olamaz.' });
  }

  try {
    const userRes = await db.query('SELECT * FROM users WHERE id = $1 LIMIT 1', [targetUserId]);
    if (userRes.rows.length === 0) {
      return res.status(404).json({ error: 'Kullanıcı bulunamadı.' });
    }

    let u = userRes.rows[0];
    const displayName = u.name ? u.name.trim() : 'Dostum';
    const logDateStr = getIstanbulDateString();

    // 1. Canlı Kilo Güncellemesi Kontrolü
    const updatedUserFromWeight = await checkAndApplyWeightUpdate(message, u);
    if (updatedUserFromWeight) {
      u = updatedUserFromWeight;
    }

    let reply = '';
    let itemsToInsert = [];
    let loggedItem = null;
    let macroSummary = null;

    // 2. Doğrudan Gemini 3.8 Flash ile Otomatik Algılama ve Hesaplama
    try {
      const timeoutLimit = new Promise((_, reject) =>
        setTimeout(() => reject(new Error('AI_TIMEOUT_15S')), 15000)
      );

      const userProfileContext = [
        `Ad: ${displayName}`,
        u.weight_kg ? `Kilo: ${u.weight_kg} kg` : null,
        u.height_cm ? `Boy: ${u.height_cm} cm` : null,
        u.goal ? `Hedef: ${u.goal}` : null,
        u.calorie_target ? `Günlük Kalori Hedefi: ${u.calorie_target} kcal` : null,
        u.protein_target ? `Günlük Protein Hedefi: ${u.protein_target}g` : null,
      ]
        .filter(Boolean)
        .join(' | ');

      const prompt = updatedUserFromWeight
        ? `Sen DietCo profesyonel beslenme ve fitness koçusun.
Danışan Bilgileri: ${userProfileContext}
Danışan kilosunu güncelledi ve yeni kilosu veritabanına ${u.weight_kg} kg olarak işlendi.
Kurallar:
- is_food_log kesinlikle false, items kesinlikle [] olsun.
- Danışanı yeni kilosu (${u.weight_kg} kg) için tebrik et ve kısa motivasyon ver.

Danışan Mesajı: "${message}"`
        : `Sen DietCo profesyonel beslenme ve fitness koçusun.
Danışan Bilgileri: ${userProfileContext}

Görev ve Kurallar:
1. ÖĞÜN KAYDI ALGILAMA:
   - Danışan yediği veya içtiği besinleri belirtiyorsa (örneğin "yedim", "içtim", "tükettim", "kaydet", "ekle" veya öğün listesi yazdıysa) "is_food_log": true yap.
   - Danışan sadece bilgi soruyorsa veya tavsiye istiyorsa "is_food_log": false ve "items": [] yap.

2. OTOMATİK BESİN VE MAKRO HESAPLAMA (is_food_log true ise):
   - Mesajdaki HER BİR yiyecek ve içeceği kendi başına tespit edip "items" dizisine ayrı ayrı ekle; hiçbirini atlama.
   - Olası klavye/yazım hatalarını bağlamdan otomatik düzelt.
   - Pişirme yöntemini (haşlanmış, ızgara, kızartma, çiğ) ve Türk mutfağı porsiyon/ölçü birimlerini (gram, ml, adet, dilim, yemek kaşığı, tatlı kaşığı, su bardağı, çay bardağı, kase, porsiyon, kepçe, ölçek) dikkate alarak bilimsel standartlarda kalori (kcal), protein (g), karbonhidrat (g) ve yağ (g) değerlerini hassasça hesapla.
   - Besin isimlerini ASLA "/" işaretiyle gruplama; kullanıcının yazdığı tekil besin adını ve miktarını parantez içinde yaz.

3. YANIT ("reply") FORMATI:
   - Öğün kaydında onay sorma, doğrudan kaydettiğini belirten kısa ve samimi bir not yaz (değerler arayüzde ayrıca görsel kartta gösterileceği için "reply" içinde uzun makro satırları tekrarına gerek yok).
   - Soru/sohbet mesajlarında kısa, bilimsel ve motive edici yanıt ver.

Danışan Mesajı: "${message}"`;

      const aiCall = ai.models.generateContent({
        model: 'gemini-3.8-flash',
        contents: prompt,
        config: {
          temperature: 0.2,
          responseMimeType: 'application/json',
          responseSchema: CHAT_RESPONSE_SCHEMA,
        },
      });

      const response = await Promise.race([aiCall, timeoutLimit]);

      let rawText = '';
      if (response && response.text) {
        rawText = typeof response.text === 'function' ? response.text() : response.text;
      } else if (response?.candidates?.[0]?.content?.parts?.[0]?.text) {
        rawText = response.candidates[0].content.parts[0].text;
      }

      const parsed = parseStructuredAIResponse(rawText);
      if (!parsed || typeof parsed.reply !== 'string') {
        throw new Error('INVALID_STRUCTURED_JSON');
      }

      reply = parsed.reply.trim();

      if (!updatedUserFromWeight && parsed.is_food_log === true) {
        itemsToInsert = sanitizeItems(parsed.items);
        loggedItem = summarizeLoggedItems(itemsToInsert);
        macroSummary = buildMacroSummary(itemsToInsert);
      }
    } catch (err) {
      console.error('⚠️ Gemini 3.8 Flash Hatası:', err.message);

      if (updatedUserFromWeight) {
        reply = `Harika ${displayName}! Güncel kilonu ${u.weight_kg} kg olarak profiline işledim. Hedefine adım adım ilerliyorsun! 💪`;
      } else {
        reply = `Şu an yapay zeka servisinde kısa bir yoğunluk yaşanıyor ${displayName}. Lütfen birkaç saniye içinde mesajını tekrar gönder, hemen hesaplayıp kaydedeyim.`;
      }
    }

    // 3. Veritabanına Çoklu Öğün Kaydı
    if (itemsToInsert.length > 0) {
      for (const item of itemsToInsert) {
        try {
          await db.query(
            `
            INSERT INTO food_logs (
              user_id, food_name, calories, protein_g, carbs_g, fats_g, log_date, created_at
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7::date, NOW())
          `,
            [
              targetUserId,
              item.food_name || 'Öğün',
              Math.round(item.calories || 0),
              parseFloat(item.protein_g || 0),
              parseFloat(item.carbs_g || 0),
              parseFloat(item.fats_g || 0),
              logDateStr,
            ]
          );
          console.log(`✅ [food_logs INSERT BAŞARILI]: ${item.food_name} (${item.calories} kcal)`);
        } catch (dbErr) {
          console.error(`🚨 [food_logs INSERT Hatası]:`, dbErr.message);
        }
      }
    }

    // 4. Sohbet Geçmişini Kaydet (checkLimit sayımı için zorunlu)
    await db
      .query(
        `INSERT INTO chat_messages (user_id, message, sender, created_at) VALUES ($1, $2, 'user', NOW())`,
        [targetUserId, message.trim()]
      )
      .catch(() => {});
    await db
      .query(
        `INSERT INTO chat_messages (user_id, message, sender, created_at) VALUES ($1, $2, 'model', NOW())`,
        [targetUserId, reply]
      )
      .catch(() => {});

    // 5. Frontend Yanıtı
    return res.status(200).json({
      reply,
      loggedItem,
      macroSummary,
      user: u,
      remainingQuestions: req.remainingQuestions,
      isPro: req.userIsPro,
    });
  } catch (fatalError) {
    console.error('Fatal Chat Error:', fatalError);
    return res.status(500).json({ error: 'Sunucu hatası oluştu.' });
  }
});

module.exports = router;