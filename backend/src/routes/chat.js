// backend/src/routes/chat.js
const express = require('express');
const router = express.Router();
const db = require('../db');
const { GoogleGenAI } = require('@google/genai');
const checkLimit = require('../middleware/checkLimit'); // 🛡️ Middleware import edildi

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

function getIstanbulDateString() {
  const now = new Date();
  const istanbulTime = new Date(now.getTime() + (3 * 60 * 60 * 1000));
  if (istanbulTime.getUTCHours() < 3) {
    istanbulTime.setUTCDate(istanbulTime.getUTCDate() - 1);
  }
  return istanbulTime.toISOString().split('T')[0];
}

function parseFoodLocally(userMessage) {
  let text = userMessage
    .replace(/İ/g, 'i').replace(/I/g, 'ı').toLowerCase()
    .replace(/ı/g, 'i').replace(/ğ/g, 'g').replace(/ü/g, 'u')
    .replace(/ş/g, 's').replace(/ö/g, 'o').replace(/ç/g, 'c');

  const countMatch = text.match(/\b(\d+(?:\.\d+)?)\b/);
  const detectedNumber = countMatch ? parseFloat(countMatch[1]) : 1;

  let foodName = 'Öğün';
  let calories = 50;
  let protein = 2;
  let carbs = 5;
  let fats = 1;

  if (/yumurta|yunurta|omlet/.test(text)) {
    const count = detectedNumber > 0 && detectedNumber <= 20 ? detectedNumber : 1;
    foodName = `Yumurta (${count} Adet)`;
    calories = Math.round(count * 75);
    protein = Number((count * 6.5).toFixed(1));
    carbs = Number((count * 0.6).toFixed(1));
    fats = Number((count * 5.0).toFixed(1));
  } else if (/tavuk|gogus|biftek|kıyma|et\b/.test(text)) {
    const gram = detectedNumber >= 10 ? detectedNumber : 100;
    foodName = `Tavuk Göğsü (${gram}g)`;
    calories = Math.round((gram / 100) * 165);
    protein = Number(((gram / 100) * 31.0).toFixed(1));
    carbs = 0;
    fats = Number(((gram / 100) * 3.6).toFixed(1));
  } else if (/peynir|kaşar|lor|süzme/.test(text)) {
    const gram = detectedNumber >= 5 ? detectedNumber : 30;
    foodName = `Beyaz Peynir (${gram}g)`;
    calories = Math.round((gram / 100) * 260);
    protein = Number(((gram / 100) * 18.0).toFixed(1));
    carbs = Number(((gram / 100) * 1.5).toFixed(1));
    fats = Number(((gram / 100) * 21.0).toFixed(1));
  } else if (/domates|salatalik|marul|yeşillik/.test(text)) {
    const gram = detectedNumber >= 10 ? detectedNumber : 100;
    foodName = `Domates (${gram}g)`;
    calories = Math.round((gram / 100) * 18);
    protein = Number(((gram / 100) * 0.9).toFixed(1));
    carbs = Number(((gram / 100) * 3.9).toFixed(1));
    fats = Number(((gram / 100) * 0.2).toFixed(1));
  } else if (/pilav|makarna|yulaf|bulgur/.test(text)) {
    const gram = detectedNumber >= 20 ? detectedNumber : 100;
    foodName = text.includes('yulaf') ? `Yulaf (${gram}g)` : (text.includes('makarna') ? `Makarna (${gram}g)` : `Pirinç Pilavı (${gram}g)`);
    calories = Math.round((gram / 100) * 130);
    protein = Number(((gram / 100) * 3.0).toFixed(1));
    carbs = Number(((gram / 100) * 28.0).toFixed(1));
    fats = Number(((gram / 100) * 0.5).toFixed(1));
  } else if (/sut|kefir|ayran/.test(text)) {
    const ml = detectedNumber >= 50 ? detectedNumber : 200;
    foodName = `Süt (${ml}ml)`;
    calories = Math.round((ml / 100) * 60);
    protein = Number(((ml / 100) * 3.3).toFixed(1));
    carbs = Number(((ml / 100) * 4.8).toFixed(1));
    fats = Number(((ml / 100) * 3.2).toFixed(1));
  } else {
    const clean = userMessage
      .replace(/yedim|içtim|ictim|tükettim|bunu ekler misin\??|öğünlerime ekle|öğünüme ekle|listeye ekle|ekle|az önce|lütfen/gi, '')
      .trim();
    foodName = clean ? clean.charAt(0).toUpperCase() + clean.slice(1) : 'Öğün';
  }

  return {
    food_name: foodName,
    calories: Math.max(calories, 1),
    protein_g: protein,
    carbs_g: carbs,
    fats_g: fats,
  };
}

function extractFoodLog(replyText, userMessage) {
  const tagMatch = replyText.match(/\[BESIN_KAYIT:\s*(\{.*?\})\s*\]/i);
  if (tagMatch) {
    try {
      const parsed = JSON.parse(tagMatch[1]);
      if (parsed.calories !== undefined && parsed.calories > 0) return parsed;
    } catch (_) {}
  }
  return parseFoodLocally(userMessage);
}

// 🛡️ checkLimit middleware'ini router.post arasına ekledik!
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

    const u = userRes.rows[0];
    const displayName = u.name ? u.name.trim() : 'Dostum';
    const logDateStr = getIstanbulDateString();

    const isFoodAction = /yedim|içtim|ictim|tükettim|ekle|atıştırdım|yumurta|yunurta|tavuk|peynir|pilav/i.test(message);

    let reply = '';
    let loggedItem = null;

    try {
      const timeoutLimit = new Promise((_, reject) =>
        setTimeout(() => reject(new Error('AI_TIMEOUT_5S')), 5000)
      );

      const prompt = `Sen DietCo fitness ve beslenme koçusun. Danışan: ${displayName}.
Danışan ne yediğini/içtiğini söylediğinde:
1. Kesinlikle onay sorma, öğünü eklediğini samimi bir dille belirt.
2. Besin adını sade tut (örn: "Yumurta (5 Adet)").
3. Kalori ve protein değerini doğru hesapla (1 yumurta ~75 kcal, 6.5g protein).
4. Mesajın sonuna şu formatta etiket bas: [BESIN_KAYIT: {"food_name": "Yumurta (5 Adet)", "calories": 375, "protein_g": 32.5, "carbs_g": 3.0, "fats_g": 25.0}]

Danışan Mesajı: ${message}`;

      const aiCall = ai.models.generateContent({
        model: 'gemini-3.8-flash',
        contents: prompt,
      });

      const response = await Promise.race([aiCall, timeoutLimit]);

      if (response && response.text) {
        reply = typeof response.text === 'function' ? response.text() : response.text;
      } else if (response?.candidates?.[0]?.content?.parts?.[0]?.text) {
        reply = response.candidates[0].content.parts[0].text;
      }
    } catch (err) {
      console.warn('⚠️ Model gecikmesi, yerel şablon devrede:', err.message);
      const fallbackItem = parseFoodLocally(message);
      reply = `Afiyet olsun ${displayName}! ${fallbackItem.food_name} öğününü kaydettim (${fallbackItem.calories} kcal, ${fallbackItem.protein_g}g protein). 💪`;
    }

    if (isFoodAction) {
      const food = extractFoodLog(reply, message);
      if (food && food.calories !== undefined) {
        loggedItem = food;

        try {
          await db.query(`
            INSERT INTO food_logs (
              user_id, food_name, calories, protein_g, carbs_g, fats_g, log_date, created_at
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7::date, NOW())
          `, [
            targetUserId,
            food.food_name || 'Öğün',
            Math.round(food.calories),
            parseFloat(food.protein_g || 0),
            parseFloat(food.carbs_g || 0),
            parseFloat(food.fats_g || 0),
            logDateStr
          ]);
          console.log(`✅ [food_logs INSERT BAŞARILI]: ${food.food_name}`);
        } catch (dbErr) {
          console.error(`🚨 [food_logs INSERT Hatası]:`, dbErr.message);
        }
      }
    }

    reply = reply
      .replace(/\[BESIN_KAYIT:\s*\{.*?\}\s*\]/gi, '')
      .replace(/```(?:json:food_log|json)?[\s\S]*?(?:```|$)/gi, '')
      .trim();

    // Mesajları kaydet (Limit sayımı için bu kayıtlar şarttır)
    await db.query(`INSERT INTO chat_messages (user_id, message, sender, created_at) VALUES ($1, $2, 'user', NOW())`, [targetUserId, message.trim()]).catch(() => {});
    await db.query(`INSERT INTO chat_messages (user_id, message, sender, created_at) VALUES ($1, $2, 'model', NOW())`, [targetUserId, reply]).catch(() => {});

    // 🛡️ checkLimit'ten gelen gerçek değerleri frontend'e iletiyoruz
    return res.status(200).json({
      reply,
      loggedItem,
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