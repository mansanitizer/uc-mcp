#!/usr/bin/env npx tsx

import { Builder, By, until, logging } from 'selenium-webdriver';
import chrome from 'selenium-webdriver/chrome.js';
import { createInterface } from 'readline';
import fs from 'fs';

// ─── Config ──────────────────────────────────────────────────────────────────
const COOKIES_FILE = 'cookies.json';
const SCREENSHOT_DIR = 'screenshots_flow';
const HEADFUL = process.argv.includes('--headful');
const DEFAULT_VPA = process.env.UC_UPI_VPA || '7378666101@ptaxis';

if (!fs.existsSync(SCREENSHOT_DIR)) fs.mkdirSync(SCREENSHOT_DIR);

// ─── Terminal Colors ─────────────────────────────────────────────────────────
const C = {
    reset: '\x1b[0m',
    bold: '\x1b[1m',
    dim: '\x1b[2m',
    green: '\x1b[32m',
    yellow: '\x1b[33m',
    cyan: '\x1b[36m',
    red: '\x1b[31m',
    magenta: '\x1b[35m',
    bgGreen: '\x1b[42m',
    bgRed: '\x1b[41m',
    white: '\x1b[37m',
};

function stepLog(step: number, total: number, emoji: string, msg: string) {
    console.log(`\n${C.cyan}[${step}/${total}]${C.reset} ${emoji}  ${C.bold}${msg}${C.reset}`);
}
function ok(msg: string) { console.log(`  ${C.green}✅ ${msg}${C.reset}`); }
function warn(msg: string) { console.log(`  ${C.yellow}⚠️  ${msg}${C.reset}`); }
function fail(msg: string) { console.log(`  ${C.red}❌ ${msg}${C.reset}`); }
function info(msg: string) { console.log(`  ${C.dim}${msg}${C.reset}`); }

// ─── Readline ────────────────────────────────────────────────────────────────
const rl = createInterface({ input: process.stdin, output: process.stdout });
function ask(prompt: string): Promise<string> {
    return new Promise(resolve => rl.question(`  ${C.yellow}▸ ${prompt}${C.reset}`, resolve));
}

// ─── Selenium Helpers ────────────────────────────────────────────────────────
async function screenshot(driver: any, name: string) {
    const data = await driver.takeScreenshot();
    fs.writeFileSync(`${SCREENSHOT_DIR}/${name}.png`, data, 'base64');
    info(`📸 Saved ${name}.png`);
}

async function jsClick(driver: any, el: any) {
    await driver.executeScript("arguments[0].click();", el);
}

async function findAndClick(driver: any, label: string, xpaths: string[]): Promise<boolean> {
    for (const xp of xpaths) {
        try {
            const els = await driver.findElements(By.xpath(xp));
            for (const el of els) {
                if (await el.isDisplayed()) {
                    ok(`Found "${label}" — clicking`);
                    await driver.executeScript("arguments[0].scrollIntoView({block: 'center'});", el);
                    await driver.sleep(500);
                    await jsClick(driver, el);
                    return true;
                }
            }
        } catch { }
    }
    fail(`"${label}" not found`);
    return false;
}

async function waitForText(driver: any, text: string, timeoutMs = 10000): Promise<boolean> {
    try {
        await driver.wait(until.elementLocated(By.xpath(`//*[contains(text(), '${text}')]`)), timeoutMs);
        return true;
    } catch {
        return false;
    }
}

// ─── Main Flow ───────────────────────────────────────────────────────────────
async function main() {
    console.log(`\n${C.bgGreen}${C.white}${C.bold}  🏠 UC InstaHelp — Interactive Booking CLI  ${C.reset}\n`);

    if (HEADFUL) info('Running in headful mode (--headful)');
    else info('Running headless. Use --headful to watch the browser.');

    // ── Build driver ──
    const prefs = new logging.Preferences();
    prefs.setLevel(logging.Type.PERFORMANCE, logging.Level.ALL);

    const options = new chrome.Options();
    options.setLoggingPrefs(prefs);
    if (!HEADFUL) options.addArguments('--headless=new');
    options.addArguments('--window-size=1920,1080');

    const driver = await new Builder()
        .forBrowser('chrome')
        .setChromeOptions(options)
        .build();

    const TOTAL_STEPS = 8;

    try {
        // ═══════════════════════════════════════════════════════════════════
        // STEP 1: Load Cookies
        // ═══════════════════════════════════════════════════════════════════
        stepLog(1, TOTAL_STEPS, '🔑', 'Loading session cookies...');
        await driver.get('https://www.urbancompany.com/JWK');

        if (fs.existsSync(COOKIES_FILE)) {
            const cookies = JSON.parse(fs.readFileSync(COOKIES_FILE, 'utf8'));
            let loaded = 0;
            for (const cookie of cookies) {
                try {
                    await driver.manage().addCookie({
                        name: cookie.name, value: cookie.value,
                        domain: cookie.domain?.startsWith('.') ? cookie.domain : undefined,
                        path: cookie.path, secure: cookie.secure, httpOnly: cookie.httpOnly,
                        expiry: cookie.expirationDate ? Math.floor(cookie.expirationDate) : undefined,
                    });
                    loaded++;
                } catch { }
            }
            ok(`Loaded ${loaded}/${cookies.length} cookies`);
        } else {
            fail(`${COOKIES_FILE} not found — you may not be logged in`);
        }

        // ═══════════════════════════════════════════════════════════════════
        // STEP 2: Navigate to InstaHelp
        // ═══════════════════════════════════════════════════════════════════
        stepLog(2, TOTAL_STEPS, '🏠', 'Navigating to InstaHelp...');
        await driver.get('https://www.urbancompany.com');
        await driver.sleep(3000);

        const ih = await driver.wait(until.elementLocated(By.xpath("//*[contains(text(), 'InstaHelp')]")), 8000);
        await ih.click();
        await driver.sleep(3000);
        ok('InstaHelp page loaded');
        await screenshot(driver, '01_instahelp');

        // ═══════════════════════════════════════════════════════════════════
        // STEP 3: Add Service
        // ═══════════════════════════════════════════════════════════════════
        stepLog(3, TOTAL_STEPS, '🛒', 'Adding service to cart...');

        const addButtons = await driver.findElements(By.xpath("//button[contains(., 'Add')]"));
        if (addButtons.length > 0) {
            await driver.executeScript("arguments[0].scrollIntoView({block: 'center'});", addButtons[0]);
            await driver.sleep(500);
            await jsClick(driver, addButtons[0]);
            ok('Clicked Add');
            await driver.sleep(2000);
        } else {
            fail('No Add button found');
            return;
        }

        // ═══════════════════════════════════════════════════════════════════
        // STEP 4: Duration Selection
        // ═══════════════════════════════════════════════════════════════════
        stepLog(4, TOTAL_STEPS, '⏱️', 'Duration selection...');
        await screenshot(driver, '02_duration_modal');

        // Detect visible duration options
        const durationOptions: { text: string; el: any }[] = [];
        const durationXpaths = [
            "//*[contains(text(), '1 hour') or contains(text(), '1 hr')]",
            "//*[contains(text(), '1.5 hour') or contains(text(), '1.5 hr')]",
            "//*[contains(text(), '2 hour') or contains(text(), '2 hr')]",
        ];
        for (const xp of durationXpaths) {
            try {
                const els = await driver.findElements(By.xpath(xp));
                for (const el of els) {
                    if (await el.isDisplayed()) {
                        const txt = (await el.getText()).trim();
                        if (txt && !durationOptions.find(d => d.text === txt)) {
                            durationOptions.push({ text: txt, el });
                        }
                    }
                }
            } catch { }
        }

        if (durationOptions.length > 1) {
            console.log('');
            durationOptions.forEach((d, i) => {
                console.log(`  ${C.cyan}[${i + 1}]${C.reset} ${d.text}`);
            });
            const choice = await ask(`Select duration [1]: `) || '1';
            const idx = parseInt(choice) - 1;
            if (durationOptions[idx]) {
                await jsClick(driver, durationOptions[idx].el);
                ok(`Selected: ${durationOptions[idx].text}`);
                await driver.sleep(1000);
            }
        } else {
            ok('Default duration (1 hour) selected');
        }

        // Click Done
        await findAndClick(driver, 'Done', [
            "//button[contains(., 'Done')]",
            "//*[contains(text(), 'Done')]",
        ]);
        await driver.sleep(3000);
        await screenshot(driver, '03_after_done');

        // ═══════════════════════════════════════════════════════════════════
        // STEP 5: View Cart → Checkout
        // ═══════════════════════════════════════════════════════════════════
        stepLog(5, TOTAL_STEPS, '🛒', 'Proceeding to checkout...');

        await findAndClick(driver, 'View Cart', ["//*[contains(text(), 'View Cart')]"]);
        await driver.sleep(5000);
        await screenshot(driver, '04_checkout');

        // ═══════════════════════════════════════════════════════════════════
        // STEP 6: Time Slot Selection
        // ═══════════════════════════════════════════════════════════════════
        stepLog(6, TOTAL_STEPS, '📅', 'Selecting time slot...');

        await findAndClick(driver, 'Select time & date', ["//*[contains(text(), 'Select time')]"]);
        await driver.sleep(5000);
        await screenshot(driver, '05_slot_modal');

        // Scrape available slots
        const timeSlots: { text: string; el: any }[] = [];
        const slotEls = await driver.findElements(By.xpath(
            "//*[contains(text(), ':') and (contains(text(), 'AM') or contains(text(), 'PM'))]"
        ));
        for (const el of slotEls) {
            try {
                const txt = (await el.getText()).trim();
                if (txt.match(/^\d{1,2}:\d{2}\s*(AM|PM)$/i) && !timeSlots.find(s => s.text === txt)) {
                    timeSlots.push({ text: txt, el });
                }
            } catch { }
        }

        // Check Instant availability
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

        // Show options
        console.log('');
        let optIdx = 1;
        if (instantAvailable) {
            console.log(`  ${C.magenta}[${optIdx}]${C.reset} ⚡ Instant (within 15 mins)`);
            optIdx++;
        }
        if (timeSlots.length > 0) {
            info('Scheduled slots:');
            timeSlots.forEach((s, i) => {
                console.log(`  ${C.cyan}[${instantAvailable ? i + 2 : i + 1}]${C.reset} ${s.text}`);
            });
        }

        if (timeSlots.length === 0 && !instantAvailable) {
            fail('No available slots found');
            return;
        }

        const slotChoice = await ask(`Select slot [1]: `) || '1';
        const slotIdx = parseInt(slotChoice) - 1;

        if (instantAvailable && slotIdx === 0) {
            // Click instant radio
            const instantEls = await driver.findElements(By.xpath("//*[contains(text(), 'Instant')]"));
            if (instantEls.length > 0) {
                // Try clicking the text and its container
                await jsClick(driver, instantEls[0]);
                try {
                    const parent = await instantEls[0].findElement(By.xpath("parent::*"));
                    await jsClick(driver, parent);
                } catch { }
            }
            ok('Selected Instant');
        } else {
            const adjustedIdx = instantAvailable ? slotIdx - 1 : slotIdx;
            const slot = timeSlots[adjustedIdx] || timeSlots[0];
            if (slot) {
                // Try clicking the text and its container
                await jsClick(driver, slot.el);
                try {
                    const parent = await slot.el.findElement(By.xpath("parent::*"));
                    await jsClick(driver, parent);
                } catch { }
                ok(`Selected slot: ${slot.text}`);
            }
        }
        await driver.sleep(2000);
        await screenshot(driver, '06_slot_selected');

        // Click Proceed to checkout
        await findAndClick(driver, 'Proceed to checkout', [
            "//*[contains(text(), 'Proceed to checkout')]",
            "//button[contains(., 'Proceed to checkout')]",
        ]);
        await driver.sleep(5000);

        // ═══════════════════════════════════════════════════════════════════
        // STEP 7: Payment
        // ═══════════════════════════════════════════════════════════════════
        stepLog(7, TOTAL_STEPS, '💳', 'Payment...');

        // Read the amount from checkout page
        let amount = '₹111';
        try {
            const amountEls = await driver.findElements(By.xpath("//*[contains(text(), 'Amount to pay')]"));
            for (const el of amountEls) {
                const parent = await el.findElement(By.xpath('..'));
                const ptxt = await parent.getText();
                const match = ptxt.match(/₹\s*(\d+)/);
                if (match) {
                    amount = `₹${match[1]}`;
                    break;
                }
            }
        } catch { }

        // Extract slot info
        let slotInfo = '';
        try {
            const slotEl = await driver.findElements(By.xpath("//*[contains(text(), 'Slot')]/following-sibling::*[1]"));
            if (slotEl.length > 0) slotInfo = await slotEl[0].getText();
        } catch { }
        if (!slotInfo) {
            try {
                const body = await driver.findElement(By.tagName('body')).getText();
                const slotMatch = body.match(/(Wed|Thu|Fri|Sat|Sun|Mon|Tue),\s*\w+\s*\d+\s*-\s*\d+:\d+\s*(AM|PM)/i);
                if (slotMatch) slotInfo = slotMatch[0];
            } catch { }
        }

        await screenshot(driver, '07_checkout_final');

        console.log('');
        console.log(`  ${C.bold}╔════════════════════════════════════╗${C.reset}`);
        console.log(`  ${C.bold}║  ${C.green}Order Summary${C.reset}${C.bold}                     ║${C.reset}`);
        console.log(`  ${C.bold}╠════════════════════════════════════╣${C.reset}`);
        console.log(`  ${C.bold}║${C.reset}  Service:  InstaHelp (1 hour)      ${C.bold}║${C.reset}`);
        if (slotInfo) console.log(`  ${C.bold}║${C.reset}  Slot:     ${slotInfo.padEnd(24)}${C.bold}║${C.reset}`);
        console.log(`  ${C.bold}║${C.reset}  Total:    ${C.green}${C.bold}${amount}${C.reset}${' '.repeat(Math.max(0, 25 - amount.length))}${C.bold}║${C.reset}`);
        console.log(`  ${C.bold}╚════════════════════════════════════╝${C.reset}`);
        console.log('');

        // Click Proceed to pay
        await findAndClick(driver, 'Proceed to pay', [
            "//*[contains(text(), 'Proceed to pay')]",
            "//button[contains(., 'Proceed')]",
            "//button[contains(., 'Pay')]",
        ]);
        await driver.sleep(8000);
        await screenshot(driver, '08_payment_methods');

        // ═══════════════════════════════════════════════════════════════════
        // STEP 8: UPI Payment
        // ═══════════════════════════════════════════════════════════════════
        stepLog(8, TOTAL_STEPS, '📱', 'UPI Payment...');

        // Check for saved UPIs
        const savedUpis: string[] = [];
        try {
            const prevUsed = await driver.findElements(By.xpath("//*[contains(text(), '@')]"));
            for (const el of prevUsed) {
                const txt = (await el.getText()).trim();
                if (txt.includes('@') && !txt.includes('Add') && !savedUpis.includes(txt)) {
                    savedUpis.push(txt);
                }
            }
        } catch { }

        console.log('');
        let upiOptIdx = 1;
        if (savedUpis.length > 0) {
            info('Saved UPI IDs:');
            savedUpis.forEach(u => {
                console.log(`  ${C.cyan}[${upiOptIdx}]${C.reset} ${u}`);
                upiOptIdx++;
            });
        }
        console.log(`  ${C.cyan}[${upiOptIdx}]${C.reset} Enter new UPI ID`);

        const upiChoice = await ask(`Choice [${upiOptIdx}]: `) || String(upiOptIdx);
        let vpa = DEFAULT_VPA;

        if (parseInt(upiChoice) <= savedUpis.length) {
            // Use saved — they would click the saved option
            // But for now we still go through "Add new" and enter it
            vpa = savedUpis[parseInt(upiChoice) - 1];
        }

        // Click "Add a new UPI ID"
        await findAndClick(driver, 'Add a new UPI ID', [
            "//*[contains(text(), 'Add a new UPI ID')]",
            "//*[contains(text(), 'Add a new UPI')]",
            "//*[contains(text(), 'new UPI')]",
        ]);
        await driver.sleep(3000);

        // Enter VPA
        if (parseInt(upiChoice) > savedUpis.length) {
            vpa = await ask(`UPI VPA [${DEFAULT_VPA}]: `) || DEFAULT_VPA;
        }

        // Find input and enter VPA
        let inputField = null;
        const inputSelectors = [
            "//input[contains(@placeholder, 'UPI') or contains(@placeholder, 'upi') or contains(@placeholder, 'VPA') or contains(@placeholder, 'vpa')]",
            "//input[@type='text']",
            "//input[contains(@placeholder, 'Enter')]",
            "//input",
        ];
        for (const sel of inputSelectors) {
            try {
                const inputs = await driver.findElements(By.xpath(sel));
                for (const inp of inputs) {
                    if (await inp.isDisplayed()) { inputField = inp; break; }
                }
                if (inputField) break;
            } catch { }
        }

        if (inputField) {
            await inputField.clear();
            await inputField.sendKeys(vpa);
            ok(`Entered VPA: ${vpa}`);
            await driver.sleep(1000);
        } else {
            fail('Could not find UPI input field');
            return;
        }

        await screenshot(driver, '09_vpa_entered');

        // Confirm payment
        console.log('');
        const confirm = await ask(`Pay ${amount} via ${vpa}? (Y/n): `) || 'Y';
        if (confirm.toLowerCase() === 'n') {
            warn('Payment cancelled by user');
            return;
        }

        // Click Proceed to pay
        await findAndClick(driver, 'Proceed to pay', [
            "//*[contains(text(), 'Proceed to pay')]",
            "//button[contains(., 'Proceed')]",
            "//button[contains(., 'Pay')]",
        ]);
        info('Waiting for payment processing...');
        await driver.sleep(10000);
        await screenshot(driver, '10_payment_initiated');

        // ═══════════════════════════════════════════════════════════════════
        // DONE: Check result
        // ═══════════════════════════════════════════════════════════════════
        const finalUrl = await driver.getCurrentUrl();
        const bodyText = await driver.findElement(By.tagName('body')).getText();

        if (finalUrl.includes('juspay') || bodyText.includes('Payment request sent')) {
            console.log('');
            console.log(`  ${C.bgGreen}${C.white}${C.bold}  ════════════════════════════════════════  ${C.reset}`);
            console.log(`  ${C.bgGreen}${C.white}${C.bold}   ✅ PAYMENT REQUEST SENT SUCCESSFULLY!   ${C.reset}`);
            console.log(`  ${C.bgGreen}${C.white}${C.bold}  ════════════════════════════════════════  ${C.reset}`);
            console.log('');
            console.log(`  ${C.bold}VPA:${C.reset}    ${vpa}`);
            console.log(`  ${C.bold}Amount:${C.reset} ${amount}`);
            console.log('');
            console.log(`  ${C.yellow}👉 Open your UPI app and approve the payment${C.reset}`);
            console.log('');
        } else {
            warn('Payment page state unclear. Check screenshots.');
            info(`URL: ${finalUrl}`);
            const lines = bodyText.split('\n').filter((l: string) => l.trim()).slice(0, 15);
            lines.forEach((l: string) => info(`| ${l}`));
        }

        await screenshot(driver, '11_final');

        // ── Save network logs ──
        const logs = await driver.manage().logs().get(logging.Type.PERFORMANCE);
        const networkLogs: any[] = [];
        for (const entry of logs) {
            try {
                const msg = JSON.parse(entry.message);
                if (msg?.message?.method === 'Network.requestWillBeSent' && msg?.message?.params?.request?.url) {
                    const url = msg.message.params.request.url;
                    if (url.includes('/api/v2/') || url.includes('juspay') || url.includes('monet')) {
                        networkLogs.push({
                            url, method: msg.message.params.request.method,
                            postData: msg.message.params.request.postData?.substring(0, 800),
                        });
                    }
                }
            } catch { }
        }
        fs.writeFileSync('network_logs.json', JSON.stringify(networkLogs, null, 2));
        info(`Captured ${networkLogs.length} API calls → network_logs.json`);

    } catch (err: any) {
        console.log('');
        console.log(`  ${C.bgRed}${C.white}${C.bold}  ❌ ERROR  ${C.reset}`);
        console.log(`  ${C.red}${err.message || err}${C.reset}`);
        await screenshot(driver, 'error_state');
    } finally {
        rl.close();
        await driver.quit();
    }
}

main();
