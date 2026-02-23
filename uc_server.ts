#!/usr/bin/env npx tsx

import express from 'express';
import dotenv from 'dotenv';
import ngrok from '@ngrok/ngrok';
import { Builder, By, until, WebDriver, logging } from 'selenium-webdriver';
import chrome from 'selenium-webdriver/chrome.js';
import fs from 'fs';

dotenv.config();

// ─── Config ──────────────────────────────────────────────────────────────────
const PORT = parseInt(process.env.PORT || '3456');
const COOKIES_FILE = 'cookies.json';
const SCREENSHOT_DIR = 'screenshots_flow';
const DEFAULT_VPA = process.env.UC_UPI_VPA || '7378666101@ptaxis';

if (!fs.existsSync(SCREENSHOT_DIR)) fs.mkdirSync(SCREENSHOT_DIR);

// ─── State Machine ───────────────────────────────────────────────────────────
type SessionState =
    | 'idle'
    | 'started'
    | 'service_added'
    | 'slots_loaded'
    | 'slot_selected'
    | 'payment_page'
    | 'payment_sent'
    | 'done'
    | 'error';

let driver: any = null;
let state: SessionState = 'idle';
let lastScreenshot: string | null = null;
let lastError: string | null = null;
let cachedSlots: { text: string; index: number }[] = [];
let cachedAmount = '';

// ─── Selenium Helpers ────────────────────────────────────────────────────────
async function screenshot(name: string): Promise<string> {
    if (!driver) return '';
    try {
        const data = await driver.takeScreenshot();
        fs.writeFileSync(`${SCREENSHOT_DIR}/${name}.png`, data, 'base64');
        lastScreenshot = data;
        return data;
    } catch { return ''; }
}

async function jsClick(el: any) {
    await driver.executeScript("arguments[0].click();", el);
}

async function findAndClick(label: string, xpaths: string[]): Promise<boolean> {
    for (const xp of xpaths) {
        try {
            const els = await driver.findElements(By.xpath(xp));
            for (const el of els) {
                if (await el.isDisplayed()) {
                    await driver.executeScript("arguments[0].scrollIntoView({block: 'center'});", el);
                    await driver.sleep(500);
                    await jsClick(el);
                    return true;
                }
            }
        } catch { }
    }
    return false;
}

function ok(data: any = {}, screenshotB64?: string) {
    return { success: true, state, ...data, ...(screenshotB64 ? { screenshot: screenshotB64 } : {}) };
}

function err(msg: string, screenshotB64?: string) {
    lastError = msg;
    return { success: false, error: msg, state, ...(screenshotB64 ? { screenshot: screenshotB64 } : {}) };
}

// ─── Express App ─────────────────────────────────────────────────────────────
const app = express();
app.use(express.json());

// ── GET /status ──────────────────────────────────────────────────────────────
app.get('/status', async (_req: express.Request, res: express.Response) => {
    res.json({
        success: true,
        state,
        hasDriver: !!driver,
        lastError,
        cachedSlots: cachedSlots.length > 0 ? cachedSlots : undefined,
        cachedAmount: cachedAmount || undefined,
    });
});

// ── GET /screenshot ──────────────────────────────────────────────────────────
app.get('/screenshot', async (_req: express.Request, res: express.Response) => {
    if (!driver) return res.json(err('No active session'));
    try {
        const img = await screenshot('api_screenshot');
        res.json(ok({ screenshot: img }));
    } catch (e: any) {
        res.json(err(e.message));
    }
});

// ── POST /start ──────────────────────────────────────────────────────────────
app.post('/start', async (req: express.Request, res: express.Response) => {
    if (driver) {
        return res.json(err('Session already active. POST /stop first.'));
    }

    try {
        const headful = req.body?.headful !== false; // Default to TRUE
        const prefs = new logging.Preferences();
        prefs.setLevel(logging.Type.PERFORMANCE, logging.Level.ALL);

        const options = new chrome.Options();
        options.setLoggingPrefs(prefs);
        if (!headful) options.addArguments('--headless=new');
        options.addArguments('--window-size=1280,1024'); // Slightly smaller, faster to render

        driver = await new Builder()
            .forBrowser('chrome')
            .setChromeOptions(options)
            .build();

        // Load cookies
        await driver.get('https://www.urbancompany.com/JWK');
        let cookiesLoaded = 0;

        if (fs.existsSync(COOKIES_FILE)) {
            const cookies = JSON.parse(fs.readFileSync(COOKIES_FILE, 'utf8'));
            for (const cookie of cookies) {
                try {
                    await driver.manage().addCookie({
                        name: cookie.name, value: cookie.value,
                        domain: cookie.domain?.startsWith('.') ? cookie.domain : undefined,
                        path: cookie.path, secure: cookie.secure, httpOnly: cookie.httpOnly,
                        expiry: cookie.expirationDate ? Math.floor(cookie.expirationDate) : undefined,
                    });
                    cookiesLoaded++;
                } catch { }
            }
        }

        // Navigate to InstaHelp
        await driver.get('https://www.urbancompany.com');
        await driver.sleep(3000);

        const ih = await driver.wait(
            until.elementLocated(By.xpath("//*[contains(text(), 'InstaHelp')]")), 8000
        );
        await ih.click();
        await driver.sleep(3000);

        state = 'started';
        lastError = null;
        cachedSlots = [];
        cachedAmount = '';

        res.json(ok({
            message: 'Browser launched, on InstaHelp page',
            cookiesLoaded,
        }));
    } catch (e: any) {
        state = 'error';
        const img = driver ? await screenshot('error_start') : undefined;
        res.json(err(`Failed to start: ${e.message}`, img));
    }
});

// ── POST /add-service ────────────────────────────────────────────────────────
app.post('/add-service', async (req: express.Request, res: express.Response) => {
    if (state !== 'started') return res.json(err(`Invalid state: ${state}. Need 'started'.`));

    try {
        const duration = (req.body?.duration as number) || 1; // 1=1hr, 2=1.5hr, 3=2hr

        // Click Add button
        const addButtons = await driver.findElements(By.xpath("//button[contains(., 'Add')]"));
        if (addButtons.length === 0) return res.json(err('No Add button found'));

        await driver.executeScript("arguments[0].scrollIntoView({block: 'center'});", addButtons[0]);
        await driver.sleep(500);
        await jsClick(addButtons[0]);
        await driver.sleep(2000);

        // Handle duration selection
        const durationXpaths = [
            "//*[contains(text(), '1 hour') or contains(text(), '1 hr')]",
            "//*[contains(text(), '1.5 hour') or contains(text(), '1.5 hr')]",
            "//*[contains(text(), '2 hour') or contains(text(), '2 hr')]",
        ];

        if (duration >= 1 && duration <= 3) {
            try {
                const els = await driver.findElements(By.xpath(durationXpaths[duration - 1]));
                for (const el of els) {
                    if (await el.isDisplayed()) {
                        await jsClick(el);
                        break;
                    }
                }
            } catch { }
        }
        await driver.sleep(1000);

        // Click Done
        await findAndClick('Done', [
            "//button[contains(., 'Done')]",
            "//*[contains(text(), 'Done')]",
        ]);
        await driver.sleep(3000);

        // Click View Cart
        await findAndClick('View Cart', ["//*[contains(text(), 'View Cart')]"]);
        await driver.sleep(5000);

        state = 'service_added';
        const durationLabels = ['1 hour', '1.5 hours', '2 hours'];
        res.json(ok({
            message: `Service added (${durationLabels[duration - 1]}), on checkout page`,
            duration: durationLabels[duration - 1],
        }));
    } catch (e: any) {
        state = 'error';
        const img = await screenshot('error_add_service');
        res.json(err(`add-service failed: ${e.message}`, img));
    }
});

// ── GET /slots ───────────────────────────────────────────────────────────────
app.get('/slots', async (_req: express.Request, res: express.Response) => {
    if (state !== 'service_added' && state !== 'slots_loaded') {
        return res.json(err(`Invalid state: ${state}. Need 'service_added'.`));
    }

    try {
        // Click "Select time & date"
        await findAndClick('Select time & date', ["//*[contains(text(), 'Select time')]"]);
        await driver.sleep(5000);

        // Scrape slots
        const slots: { text: string; index: number }[] = [];
        const slotEls = await driver.findElements(By.xpath(
            "//*[contains(text(), ':') and (contains(text(), 'AM') or contains(text(), 'PM'))]"
        ));

        let idx = 0;
        for (const el of slotEls) {
            try {
                if (await el.isDisplayed()) {
                    const txt = (await el.getText()).trim();
                    const match = txt.match(/(\d{1,2}:\d{2}\s*(AM|PM))/i);
                    if (match) {
                        const timeOnly = match[1].trim().toUpperCase();
                        if (!slots.find(s => s.text === timeOnly)) {
                            slots.push({ text: timeOnly, index: idx });
                            idx++;
                        }
                    }
                }
            } catch { }
        }

        // Check Instant
        let instantAvailable = false;
        try {
            const instantEls = await driver.findElements(By.xpath("//*[contains(text(), 'Instant')]"));
            for (const el of instantEls) {
                const parentText = await el.getText();
                if (!parentText.includes('Unavailable')) {
                    instantAvailable = true;
                }
            }
        } catch { }

        if (instantAvailable) {
            slots.unshift({ text: '⚡ Instant (within 15 mins)', index: 0 });
        }

        // Re-calculate all indices to be strictly sequential starts from 0
        const finalSlots = slots.map((s, i) => ({ ...s, index: i }));

        cachedSlots = finalSlots;
        state = 'slots_loaded';
        res.json(ok({
            message: `Found ${finalSlots.length} available slots`,
            slots: finalSlots,
            hint: 'POST /select-slot with { "index": 0 } to pick the first slot',
        }));
    } catch (e: any) {
        state = 'error';
        const img = await screenshot('error_slots');
        res.json(err(`slots failed: ${e.message}`, img));
    }
});

// ── POST /select-slot ────────────────────────────────────────────────────────
app.post('/select-slot', async (req: express.Request, res: express.Response) => {
    if (state !== 'slots_loaded') return res.json(err(`Invalid state: ${state}. Need 'slots_loaded'.`));

    try {
        const slotIndex = req.body?.index ?? 0;
        const selectedSlot = cachedSlots[slotIndex];
        if (!selectedSlot) return res.json(err(`Invalid slot index: ${slotIndex}`));

        console.log(`[select-slot] Picking: ${selectedSlot.text} (index: ${selectedSlot.index})`);

        if (selectedSlot.text.includes('Instant')) {
            // Instant
            const clicked = await findAndClick('Instant slot', [
                "//*[contains(text(), 'Instant') and not(contains(text(), 'Unavailable'))]",
                "//*[contains(text(), 'within 15 mins')]"
            ]);
            if (!clicked) return res.json(err('Could not find Instant slot or it is unavailable'));
        } else {
            // Scheduled - Re-find by text to be safe
            const timeText = selectedSlot.text;
            console.log(`[select-slot] Searching for text: ${timeText}`);
            const clicked = await findAndClick(timeText, [
                `//*[text()='${timeText}']`,
                `//*[contains(text(), '${timeText}')]`
            ]);
            if (!clicked) {
                console.log(`[select-slot] Fallback to index search...`);
                const slotEls = await driver.findElements(By.xpath(
                    "//*[contains(text(), ':') and (contains(text(), 'AM') or contains(text(), 'PM'))]"
                ));
                const validEls: any[] = [];
                for (const el of slotEls) {
                    try {
                        if (await el.isDisplayed()) {
                            const txt = (await el.getText()).trim();
                            const match = txt.match(/(\d{1,2}:\d{2}\s*(AM|PM))/i);
                            if (match) validEls.push(el);
                        }
                    } catch { }
                }
                const el = validEls[selectedSlot.index];
                if (el) {
                    console.log(`[select-slot] Clicking element at index ${selectedSlot.index}`);
                    await jsClick(el);
                    try { await jsClick(await el.findElement(By.xpath("parent::*"))); } catch { }
                } else {
                    return res.json(err(`Could not find slot with text '${timeText}' or index ${selectedSlot.index}`));
                }
            }
        }

        await driver.sleep(2000);

        // Click Proceed to checkout
        console.log('[select-slot] Clicking Proceed to checkout');
        const proceedClicked = await findAndClick('Proceed to checkout', [
            "//*[contains(text(), 'Proceed to checkout')]",
            "//button[contains(., 'Proceed to checkout')]",
            "//button[contains(., 'Proceed')]",
            "//div[contains(text(), 'Proceed')]"
        ]);

        if (!proceedClicked) {
            // Check if we are ALREADY on checkout page
            const bodyText = await driver.findElement(By.tagName('body')).getText();
            if (!bodyText.includes('Order Summary') && !bodyText.includes('Payable')) {
                return res.json(err('Failed to click Proceed to checkout and not on Order Summary page.'));
            }
        }

        await driver.sleep(4000);
        state = 'slot_selected';

        res.json(ok({
            message: `Selected: ${selectedSlot.text}. On checkout page.`,
            selectedSlot: selectedSlot.text,
            hint: 'GET /summary for order details, or POST /pay with { "vpa": "..." }',
        }));
    } catch (e: any) {
        state = 'error';
        const img = await screenshot('error_select_slot');
        res.json(err(`select-slot failed: ${e.message}`, img));
    }
});

// ── GET /summary ─────────────────────────────────────────────────────────────
app.get('/summary', async (_req: express.Request, res: express.Response) => {
    if (!driver) return res.json(err('No active session'));

    try {
        // Extract amount
        let amount = '';
        try {
            const bodyText = await driver.findElement(By.tagName('body')).getText();
            const match = bodyText.match(/₹\s*(\d+)/);
            if (match) amount = `₹${match[1]}`;

            // Try to find slot info
            const slotMatch = bodyText.match(/(Wed|Thu|Fri|Sat|Sun|Mon|Tue),\s*\w+\s*\d+.*?\d+:\d+\s*(AM|PM)/i);
            cachedAmount = amount;

            res.json(ok({
                amount,
                slotInfo: slotMatch ? slotMatch[0] : undefined,
                bodyPreview: bodyText.substring(0, 500),
            }));
        } catch {
            res.json(ok({ amount: 'unknown' }));
        }
    } catch (e: any) {
        res.json(err(e.message));
    }
});

// ── POST /pay ────────────────────────────────────────────────────────────────
app.post('/pay', async (req: express.Request, res: express.Response) => {
    if (state !== 'slot_selected' && state !== 'payment_page') {
        return res.json(err(`Invalid state: ${state}. Need 'slot_selected' or 'payment_page'.`));
    }

    try {
        const vpa = req.body?.vpa || DEFAULT_VPA;

        if (state === 'slot_selected') {
            await findAndClick('Proceed to pay', ["//*[contains(text(), 'Proceed to pay')]"]);
            await driver.sleep(6000);
            state = 'payment_page';
        }

        const inputSelectors = [
            "//input[contains(@placeholder, 'UPI') or contains(@placeholder, 'upi') or contains(@placeholder, 'VPA')]",
            "//input[@type='text' and contains(@placeholder, '@')]",
            "//input[contains(@placeholder, 'Enter')]",
        ];

        const findInput = async () => {
            for (const sel of inputSelectors) {
                try {
                    const inputs = await driver.findElements(By.xpath(sel));
                    for (const inp of inputs) {
                        if (await inp.isDisplayed()) return inp;
                    }
                } catch { }
            }
            return null;
        };

        let inputField = await findInput();

        if (!inputField) {
            await findAndClick('Add a new UPI ID', [
                "//*[contains(text(), 'Add a new UPI ID')]",
                "//*[contains(text(), 'Add a new UPI')]",
                "//*[contains(text(), 'new UPI')]",
                "//*[contains(text(), 'Add another UPI')]",
                "//*[text()='UPI']",
                "//*[contains(text(), 'Pay via UPI')]"
            ]);
            await driver.sleep(3000);
            inputField = await findInput();
        }

        if (!inputField) {
            return res.json(err('Could not find UPI input field'));
        }

        await inputField.clear();
        await inputField.sendKeys(vpa);
        await driver.sleep(1000);

        // Click final Proceed to pay
        await findAndClick('Proceed to pay', [
            "//*[contains(text(), 'Proceed to pay')]",
            "//button[contains(., 'Proceed')]",
            "//button[contains(., 'Pay')]",
        ]);
        await driver.sleep(8000);

        const finalUrl = await driver.getCurrentUrl();
        const bodyText = await driver.findElement(By.tagName('body')).getText();
        const isJuspay = finalUrl.includes('juspay') || bodyText.includes('Payment request sent');

        state = 'payment_sent';

        res.json(ok({
            message: isJuspay
                ? '✅ UPI collect request sent!'
                : 'Payment initiated — check window for status.',
            vpa,
            amount: cachedAmount,
            juspayRedirect: isJuspay,
            finalUrl,
        }));
    } catch (e: any) {
        state = 'error';
        res.json(err(`pay failed: ${e.message}`));
    }
});

// ── POST /stop ───────────────────────────────────────────────────────────────
app.post('/stop', async (_req: express.Request, res: express.Response) => {
    try {
        if (driver) {
            await driver.quit();
            driver = null;
        }
        state = 'idle';
        lastError = null;
        cachedSlots = [];
        cachedAmount = '';
        res.json({ success: true, message: 'Session closed', state: 'idle' });
    } catch (e: any) {
        driver = null;
        state = 'idle';
        res.json({ success: true, message: `Closed with warning: ${e.message}`, state: 'idle' });
    }
});

// ── POST /reset ──────────────────────────────────────────────────────────────
app.post('/reset', async (_req: express.Request, res: express.Response) => {
    try {
        if (driver) await driver.quit();
    } catch { }
    driver = null;
    state = 'idle';
    lastError = null;
    cachedSlots = [];
    cachedAmount = '';
    res.json({ success: true, message: 'Reset complete', state: 'idle' });
});

// ── GET / ────────────────────────────────────────────────────────────────────
app.get('/', (_req, res) => {
    res.json({
        name: 'UC InstaHelp Booking Agent API',
        version: '1.0',
        state,
        endpoints: [
            { method: 'GET', path: '/', description: 'This help page' },
            { method: 'GET', path: '/status', description: 'Current session state' },
            { method: 'GET', path: '/screenshot', description: 'Current page screenshot (base64)' },
            { method: 'POST', path: '/start', description: 'Launch browser → InstaHelp', body: '{ headful?: boolean }' },
            { method: 'POST', path: '/add-service', description: 'Add service + duration → View Cart', body: '{ duration?: 1|2|3 }' },
            { method: 'GET', path: '/slots', description: 'Open slot picker, return available slots' },
            { method: 'POST', path: '/select-slot', description: 'Pick a slot → Proceed to checkout', body: '{ index: number }' },
            { method: 'GET', path: '/summary', description: 'Order summary (amount, slot)' },
            { method: 'POST', path: '/pay', description: 'Enter UPI VPA → pay', body: '{ vpa?: string }' },
            { method: 'POST', path: '/stop', description: 'Close browser session' },
            { method: 'POST', path: '/reset', description: 'Force reset (kills browser)' },
        ],
        flow: 'POST /start → POST /add-service → GET /slots → POST /select-slot → POST /pay → POST /stop',
    });
});

// ─── Start Server ────────────────────────────────────────────────────────────
app.listen(PORT, async () => {
    console.log('');
    console.log('  ╔════════════════════════════════════════════════╗');
    console.log('  ║  🤖 UC InstaHelp — Booking Agent API Server   ║');
    console.log('  ╠════════════════════════════════════════════════╣');
    console.log(`  ║  Local:  http://localhost:${PORT}                ║`);
    console.log('  ║                                                ║');
    console.log('  ║  Flow:                                         ║');
    console.log('  ║   POST /start                                  ║');
    console.log('  ║   POST /add-service { duration: 1 }            ║');
    console.log('  ║   GET  /slots                                  ║');
    console.log('  ║   POST /select-slot { index: 0 }               ║');
    console.log('  ║   POST /pay { vpa: "..." }                     ║');
    console.log('  ║   POST /stop                                   ║');
    console.log('  ╚════════════════════════════════════════════════╝');
    console.log('');

    // Try ngrok auto-tunnel
    try {
        const listener = await ngrok.connect({
            addr: PORT,
            authtoken: process.env.NGROK_AUTHTOKEN,
        });
        console.log(`  🌐 ngrok tunnel: ${listener.url()}`);
        console.log('');
    } catch (e: any) {
        console.log('  ℹ️  ngrok failed:', e.message);
        console.log(`     To expose manually: npx ngrok http ${PORT}`);
        console.log('');
    }
});
