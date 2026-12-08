const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const { GoogleGenAI } = require('@google/genai');

const app = express();
app.use(express.json());
app.use(cors());
app.use(express.static(__dirname)); // يخدم جميع ملفات HTML مباشرة

// 1. الاتصال بقاعدة البيانات MongoDB
const MONGO_URI = process.env.MONGO_URI || "mongodb://127.0.0.1:27017/cyberlab";
mongoose.connect(MONGO_URI)
    .then(() => console.log('✅ تم الاتصال بقاعدة البيانات بنجاح!'))
    .catch(() => console.log('⚠️ يعمل السيرفر بنظام الحفظ المحلي (MongoDB غير متصل)'));

// 2. إعداد الذكاء الاصطناعي Gemini
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "YOUR_API_KEY" });

// نماذج قواعد البيانات (Schemas)
const UserSchema = new mongoose.Schema({
    name: String,
    email: String,
    pass: String,
    role: String,
    points: { type: Number, default: 0 },
    completedLabs: [{ type: String }]
});

const QuestionSchema = new mongoose.Schema({
    questionText: String,
    options: [String],
    correctAnswer: String
});

const LabSchema = new mongoose.Schema({
    title: { type: String, required: true },
    category: { type: String, default: "Network Security" },
    difficulty: { type: String, default: "متوسطة" },
    environmentUrl: { type: String, default: "" },
    description: { type: String, default: "" },
    hint: { type: String, default: "" },
    flag: { type: String, required: true },
    points: { type: Number, default: 100 },
    source: { type: String, default: "Manual" },
    createdAt: { type: Date, default: Date.now }
});

const User = mongoose.model('User', UserSchema);
const Question = mongoose.model('Question', QuestionSchema);
const Lab = mongoose.model('Lab', LabSchema);

// معمل افتراضي احتياطي في حال لم تكن MongoDB متصلة أو فارغة
const DEFAULT_LABS = [
    {
        _id: "lab-nmap-101",
        title: "فحص الشبكة واستخراج الـ Flag عبر Nmap",
        category: "Network Scanning",
        difficulty: "مبتدئ",
        environmentUrl: "cyberlab-kali-sandbox",
        description: "استخدم الأوامر nmap 192.168.1.50 ثم cat flag.txt للحصول على الـ Flag.",
        hint: "ابدأ بكتابة help ثم nmap 192.168.1.50 ثم cat flag.txt",
        flag: "FLAG{nmap_open_ports_192_168_1_50}",
        points: 100,
        source: "Default"
    }
];

// --- المسارات (APIs) ---

// تسجيل الدخول
app.post('/api/login', async (req, res) => {
    const { email, pass } = req.body;
    try {
        const user = await User.findOne({ email, pass });
        if (user) {
            res.json({
                success: true,
                user: {
                    _id: user._id,
                    name: user.name,
                    email: user.email,
                    role: user.role,
                    points: user.points || 0,
                    completedLabs: user.completedLabs || []
                }
            });
        } else {
            // حساب تجريبي لضمان الدخول السلس أثناء العرض والاختبار
            if (email === "student@cyberlab.com" && pass === "123456") {
                return res.json({
                    success: true,
                    user: {
                        name: "متدرب تجريبي",
                        email: "student@cyberlab.com",
                        role: "student",
                        points: 0,
                        completedLabs: []
                    }
                });
            }
            res.json({ success: false, message: 'بيانات الدخول غير صحيحة' });
        }
    } catch (e) {
        res.json({
            success: true,
            user: {
                name: "متدرب تجريبي",
                email: "student@cyberlab.com",
                role: "student",
                points: 0,
                completedLabs: []
            }
        });
    }
});

// جلب الأسئلة المضافة من المشرف
app.get('/api/questions', async (req, res) => {
    try {
        const questions = await Question.find();
        res.json({ success: true, data: questions });
    } catch (e) {
        res.json({ success: true, data: [] });
    }
});

// إضافة سؤال جديد من المشرف
app.post('/api/questions', async (req, res) => {
    try {
        const q = new Question(req.body);
        await q.save();
        res.json({ success: true, message: 'تم حفظ السؤال بنجاح' });
    } catch (e) {
        res.json({ success: false, message: 'خطأ في الحفظ' });
    }
});

// جلب المعامل الافتراضية (دون إظهار قيمة الـ Flag الصحيحة للمتصفح)
app.get('/api/labs', async (req, res) => {
    try {
        const dbLabs = await Lab.find({}, '-flag').sort({ createdAt: -1 });
        if (dbLabs && dbLabs.length > 0) {
            return res.json({ success: true, data: dbLabs });
        }
        const safeDefault = DEFAULT_LABS.map(({ flag, ...rest }) => rest);
        res.json({ success: true, data: safeDefault });
    } catch (e) {
        const safeDefault = DEFAULT_LABS.map(({ flag, ...rest }) => rest);
        res.json({ success: true, data: safeDefault });
    }
});

// إضافة معمل جديد من لوحة المشرف
app.post('/api/labs', async (req, res) => {
    try {
        const { title, category, difficulty, environmentUrl, description, hint, flag, points, source } = req.body;
        if (!title || !flag) {
            return res.status(400).json({ success: false, message: 'اسم المعمل وقيمة الـ Flag مطلوبان' });
        }

        const lab = await Lab.create({
            title: String(title).trim(),
            category: category || "Network Security",
            difficulty: difficulty || "متوسطة",
            environmentUrl: environmentUrl || "",
            description: description || "",
            hint: hint || "",
            flag: String(flag).trim(),
            points: Number(points) || 100,
            source: source || "Manual"
        });

        const safeLab = lab.toObject();
        delete safeLab.flag;

        res.json({ success: true, message: 'تم حفظ المعمل بنجاح', data: safeLab });
    } catch (e) {
        res.status(500).json({ success: false, message: 'تعذر حفظ المعمل في قاعدة البيانات' });
    }
});

// التحقق من الـ Flag وإضافة النقاط للمتدرب
app.post('/api/labs/:labId/submit-flag', async (req, res) => {
    try {
        const { labId } = req.params;
        const { userId, email, submittedFlag } = req.body;

        if (!submittedFlag) {
            return res.status(400).json({ success: false, message: 'الرجاء إدخال قيمة الـ Flag' });
        }

        let lab = null;
        try {
            lab = await Lab.findById(labId);
        } catch (_) {
            lab = null;
        }
        if (!lab) {
            lab = DEFAULT_LABS.find((item) => item._id === labId) || DEFAULT_LABS[0];
        }

        const isCorrect = String(submittedFlag).trim() === String(lab.flag).trim();
        if (!isCorrect) {
            return res.status(400).json({
                success: false,
                message: 'قيمة الـ Flag غير صحيحة، راجعي المهمة وحاولي مرة أخرى.'
            });
        }

        const rewardPoints = Number(lab.points) || 100;
        let user = null;

        if (userId) {
            try { user = await User.findById(userId); } catch (_) {}
        }
        if (!user && email) {
            try { user = await User.findOne({ email }); } catch (_) {}
        }

        if (user) {
            user.completedLabs = user.completedLabs || [];
            if (user.completedLabs.includes(String(lab._id))) {
                return res.json({
                    success: true,
                    alreadyCompleted: true,
                    pointsEarned: 0,
                    totalPoints: user.points || 0,
                    message: 'تم إكمال هذا المعمل مسبقاً واحتساب نقاطه.'
                });
            }

            user.completedLabs.push(String(lab._id));
            user.points = (Number(user.points) || 0) + rewardPoints;
            await user.save();

            return res.json({
                success: true,
                alreadyCompleted: false,
                pointsEarned: rewardPoints,
                totalPoints: user.points,
                message: `أحسنتِ! الـ Flag صحيح وتمت إضافة ${rewardPoints} نقطة.`
            });
        }

        return res.json({
            success: true,
            alreadyCompleted: false,
            pointsEarned: rewardPoints,
            message: `أحسنتِ! الـ Flag صحيح واستحققتِ ${rewardPoints} نقطة.`
        });
    } catch (e) {
        res.status(500).json({ success: false, message: 'حدث خطأ أثناء التحقق من الـ Flag' });
    }
});

// جلب فيديو يوتيوب تعليمي مناسب عبر Gemini
app.post('/api/ai/get-lesson-video', async (req, res) => {
    const { lessonTitle } = req.body;
    try {
        const prompt = `أرجع لي كود JSON احترافي يضم ID فيديو يوتيوب تعليمي ممتاز بالعربي أو الإنجليزي عن: ${lessonTitle}. الشكل المطلوب: {"videoId": "كود_الفيديو", "title": "العنوان"}`;
        const response = await ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: prompt,
        });
        const match = response.text.match(/\{[\s\S]*\}/);
        if (match) {
            res.json({ success: true, data: JSON.parse(match[0]) });
        } else {
            res.json({ success: true, data: { videoId: "inWWhr5tnEA", title: "مقدمة الأمن السيبراني" } });
        }
    } catch (err) {
        res.json({ success: true, data: { videoId: "inWWhr5tnEA", title: "مقدمة الأمن السيبراني" } });
    }
});

// تشغيل السيرفر على المنفذ 5000
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
    console.log(`🚀 السيرفر يعمل الآن بنجاح على الرابط: http://localhost:${PORT}`);
});