require('dotenv').config();
const { Telegraf, Markup } = require('telegraf');
const mongoose = require('mongoose');
const Fuse = require('fuse.js');

const bot = new Telegraf(process.env.BOT_TOKEN);

// ==========================================
// 1. إعداد قاعدة البيانات (MongoDB)
// ==========================================
const movieSchema = new mongoose.Schema({
    title: String,
    link: String 
});
const Movie = mongoose.model('Movie', movieSchema);

mongoose.connect(process.env.MONGODB_URI)
    .then(() => console.log('✅ Connected to MongoDB!'))
    .catch(err => console.error('❌ MongoDB Connection Error:', err));

// ==========================================
// 2. لوحة تحكم الأدمن (الصاوي) - إضافة فيلم
// ==========================================
bot.command('add', async (ctx) => {
    if (ctx.from.id !== Number(process.env.ADMIN_ID)) {
        return ctx.reply('⛔ أنت مش الأدمن يا معلم!');
    }

    const text = ctx.message.text.replace('/add ', '');
    const [title, link] = text.split(' - ');

    if (!title || !link) {
        return ctx.reply('⚠️ اكتب الكوماند صح كدة:\n/add اسم الفيلم - اللينك المختصر\n\nمثال:\n/add Avatar - https://link.com/123');
    }

    const cleanTitle = title.trim();
    const cleanLink = link.trim();

    // --- (حماية الروابط) --- 
    const urlPattern = /^https?:\/\//i;
    if (!urlPattern.test(cleanLink)) {
        return ctx.reply('❌ اللينك ده مش مظبوط! لازم يبدأ بـ http:// أو https://');
    }

    try {
        // --- (منع تكرار الأسماء) ---
        const existingMovie = await Movie.findOne({ title: { $regex: new RegExp('^' + cleanTitle + '$', 'i') } });
        
        if (existingMovie) {
            return ctx.reply(`⚠️ الفيلم "${cleanTitle}" متضاف قبل كدة بالفعل يا نجم!\nاللينك بتاعه الحالي: ${existingMovie.link}`);
        }

        const newMovie = new Movie({ 
            title: cleanTitle, 
            link: cleanLink 
        });
        await newMovie.save();
        ctx.reply(`✅ عاش يا صاوي! تم إضافة الفيلم: ${cleanTitle}\nومربوط باللينك بنجاح!`);
    } catch (err) {
        ctx.reply('❌ حصلت مشكلة في إضافة الفيلم للداتابيز.');
        console.error(err);
    }
});

// ==========================================
// 3. كوماند مسح كل الأفلام (للأدمن فقط)
// ==========================================
bot.command('cleardb', async (ctx) => {
    if (ctx.from.id !== Number(process.env.ADMIN_ID)) {
        return ctx.reply('⛔ الصلاحية دي للأدمن بس يا غالي!');
    }

    try {
        const result = await Movie.deleteMany({});
        ctx.reply(`🧹 تم تنظيف الداتابيز بالكامل!\nتم مسح ${result.deletedCount} فيلم. الداتابيز دلوقتي على الزيرو 🚀`);
    } catch (err) {
        ctx.reply('❌ حصلت مشكلة ومقدرتش امسح الداتا.');
        console.error(err);
    }
});

// ==========================================
// 4. البحث الذكي والأزرار (Fuzzy Search المطور)
// ==========================================
bot.on('text', async (ctx) => {
    // تجاهل الكوماندز عشان متتداخلش مع البحث
    if (ctx.message.text.startsWith('/')) return;

    const userQuery = ctx.message.text;
    const loadingMessage = await ctx.reply('🔍 جاري البحث في أرشيف els movies...');

    try {
        const movies = await Movie.find({});
        
        const fuse = new Fuse(movies, {
            keys: ['title'],
            threshold: 0.4 // نسبة المرونة في البحث (عشان الفرانكو والغلطات الإملائية)
        });

        const results = fuse.search(userQuery);

        // مسح رسالة "جاري البحث" بأمان
        try {
            await ctx.telegram.deleteMessage(ctx.chat.id, loadingMessage.message_id);
        } catch (e) {
            console.log("Could not delete loading message");
        }

        if (results.length > 0) {
            const buttons = [];
            const urlPattern = /^https?:\/\//i;

            // هنلف على كل النتائج اللي طلعت من البحث (بحد أقصى أول 8 نتائج)
            const maxResults = results.slice(0, 8); 

            maxResults.forEach(res => {
                const movie = res.item;
                
                // نتأكد إن اللينك سليم قبل ما نعمل الزرار
                if (urlPattern.test(movie.link)) {
                    buttons.push([Markup.button.url(`🎬 ${movie.title}`, movie.link)]);
                }
            });

            if (buttons.length === 0) {
                return ctx.reply('⚠️ لقيت نتائج بس الروابط بتاعتها فيها مشكلة. يرجى مراجعة الأدمن!');
            }

            // نبعت رسالة واحدة فيها كل الأزرار
            await ctx.reply(
                `🍿 لقيتلك الأفلام دي القريبة من بحثك يا نجم! اختار اللي يعجبك:\n\n👇 اضغط على اسم الفيلم للمشاهدة:`,
                {
                    ...Markup.inlineKeyboard(buttons)
                }
            );

        } else {
            ctx.reply('والله يا صاحبي دورتلك في كل حتة وملقيتش الفيلم ده. راجع الحروف كدة أو اطلب من الأدمن يضيفه.');
        }
    } catch (error) {
        console.error("Search Error:", error.message);
        ctx.reply('❌ حصل خطأ في السيرفر أثناء البحث.');
    }
});

// ==========================================
// 5. تشغيل البوت وإغلاقه بأمان
// ==========================================
bot.launch().then(() => {
    console.log('🤖 Els Movies Bot is Live & Ready! 🚀');
});

// إيقاف البوت بشكل نظيف عند قفل السيرفر
process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));
// ==========================================
// 6. سيرفر ويب بسيط عشان الهوست (Render) ميفصلش البوت
// ==========================================
const express = require('express');
const app = express();

app.get('/', (req, res) => {
    res.send('🤖 Els Movies Bot is alive and running!');
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`🌐 Web server is listening on port ${PORT}`);
});