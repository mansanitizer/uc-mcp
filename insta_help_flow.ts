
import { Builder, By, Key, until, logging } from 'selenium-webdriver';
import chrome from 'selenium-webdriver/chrome.js';
import fs from 'fs';

const COOKIES_FILE = 'cookies.json';
const SCREENSHOT_DIR = 'screenshots_flow';

if (!fs.existsSync(SCREENSHOT_DIR)) {
    fs.mkdirSync(SCREENSHOT_DIR);
}

async function takeScreenshot(driver: any, name: string) {
    const data = await driver.takeScreenshot();
    fs.writeFileSync(`${SCREENSHOT_DIR}/${name}.png`, data, 'base64');
    console.log(`  📸 ${name}.png`);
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
                    console.log(`  ✅ Found "${label}" — clicking`);
                    await jsClick(driver, el);
                    return true;
                }
            }
        } catch (e) { }
    }
    console.log(`  ❌ "${label}" not found`);
    return false;
}

async function main() {
    const prefs = new logging.Preferences();
    prefs.setLevel(logging.Type.PERFORMANCE, logging.Level.ALL);

    const options = new chrome.Options();
    options.setLoggingPrefs(prefs);
    options.addArguments('--headless=new');
    options.addArguments('--window-size=1920,1080');

    const driver = await new Builder()
        .forBrowser('chrome')
        .setChromeOptions(options)
        .build();

    try {
        // === Load cookies ===
        console.log("🔑 Loading cookies...");
        await driver.get('https://www.urbancompany.com/JWK');
        if (fs.existsSync(COOKIES_FILE)) {
            const cookies = JSON.parse(fs.readFileSync(COOKIES_FILE, 'utf8'));
            console.log(`  Loading ${cookies.length} cookies`);
            for (const cookie of cookies) {
                try {
                    await driver.manage().addCookie({
                        name: cookie.name, value: cookie.value,
                        domain: cookie.domain?.startsWith('.') ? cookie.domain : undefined,
                        path: cookie.path, secure: cookie.secure, httpOnly: cookie.httpOnly,
                        expiry: cookie.expirationDate ? Math.floor(cookie.expirationDate) : undefined
                    });
                } catch (e) { }
            }
        }

        // === Step 1: InstaHelp ===
        console.log("\n🏠 Step 1: Homepage → InstaHelp...");
        await driver.get('https://www.urbancompany.com');
        await driver.sleep(3000);
        const instaHelp = await driver.wait(until.elementLocated(By.xpath("//*[contains(text(), 'InstaHelp')]")), 5000);
        await instaHelp.click();
        await driver.sleep(3000);

        // === Step 2: Add ===
        console.log("🛒 Step 2: Click Add...");
        const addButtons = await driver.findElements(By.xpath("//button[contains(., 'Add')]"));
        if (addButtons.length > 0) {
            await driver.executeScript("arguments[0].scrollIntoView({block: 'center'});", addButtons[0]);
            await driver.sleep(500);
            await jsClick(driver, addButtons[0]);
            await driver.sleep(2000);
        }

        // === Step 3: Done ===
        console.log("✅ Step 3: Click Done...");
        await findAndClick(driver, "Done", ["//button[contains(., 'Done')]", "//*[contains(text(), 'Done')]"]);
        await driver.sleep(3000);

        // === Step 4: View Cart ===
        console.log("🛒 Step 4: Click View Cart...");
        await findAndClick(driver, "View Cart", ["//*[contains(text(), 'View Cart')]"]);
        await driver.sleep(5000);

        // === Step 5: Select time & date ===
        console.log("📅 Step 5: Click 'Select time & date'...");
        await findAndClick(driver, "Select time & date", ["//*[contains(text(), 'Select time')]"]);
        await driver.sleep(5000);

        // === Step 6: Pick time slot ===
        console.log("⏰ Step 6: Select time slot...");
        const allTimeSlots = await driver.findElements(By.xpath(
            "//*[contains(text(), ':') and (contains(text(), 'AM') or contains(text(), 'PM'))]"
        ));
        for (const slot of allTimeSlots) {
            try {
                const txt = (await slot.getText()).trim();
                if (txt.match(/^\d{1,2}:\d{2}\s*(AM|PM)$/i)) {
                    console.log(`  ⏰ Clicking slot: "${txt}"`);
                    await jsClick(driver, slot);
                    await driver.sleep(2000);
                    break;
                }
            } catch { }
        }

        // === Step 7: Proceed to checkout ===
        console.log("🚀 Step 7: Proceed to checkout...");
        await findAndClick(driver, "Proceed to checkout", ["//*[contains(text(), 'Proceed to checkout')]"]);
        await driver.sleep(5000);

        // === Step 8: Proceed to pay ===
        console.log("\n💳 Step 8: Click 'Proceed to pay'...");
        await findAndClick(driver, "Proceed to pay", ["//*[contains(text(), 'Proceed to pay')]"]);
        await driver.sleep(8000);
        await takeScreenshot(driver, '08_payment_methods');

        // === Step 9: Click "Add a new UPI ID" ===
        console.log("\n📱 Step 9: Click 'Add a new UPI ID'...");
        const upiClicked = await findAndClick(driver, "Add a new UPI ID", [
            "//*[contains(text(), 'Add a new UPI ID')]",
            "//*[contains(text(), 'Add a new UPI')]",
            "//*[contains(text(), 'new UPI')]"
        ]);
        if (upiClicked) {
            await driver.sleep(3000);
        }
        await takeScreenshot(driver, '09_upi_popup');

        // === Step 10: Enter VPA in the text field ===
        console.log("\n✏️ Step 10: Enter UPI VPA...");
        const VPA = '7378666101@ptaxis';

        // Find the input field — try multiple selectors
        let inputField = null;
        const inputSelectors = [
            "//input[contains(@placeholder, 'UPI') or contains(@placeholder, 'upi') or contains(@placeholder, 'VPA') or contains(@placeholder, 'vpa')]",
            "//input[@type='text']",
            "//input[contains(@placeholder, 'Enter')]",
            "//input[contains(@name, 'upi') or contains(@name, 'vpa')]",
            "//input[contains(@class, 'upi') or contains(@class, 'UPI')]",
            "//input"
        ];

        for (const sel of inputSelectors) {
            try {
                const inputs = await driver.findElements(By.xpath(sel));
                for (const inp of inputs) {
                    if (await inp.isDisplayed()) {
                        inputField = inp;
                        const placeholder = await inp.getAttribute('placeholder') || '';
                        console.log(`  ✅ Found input field (placeholder: "${placeholder}")`);
                        break;
                    }
                }
                if (inputField) break;
            } catch { }
        }

        if (inputField) {
            await inputField.clear();
            await inputField.sendKeys(VPA);
            console.log(`  ✅ Entered VPA: ${VPA}`);
            await driver.sleep(1000);
        } else {
            console.log("  ❌ Could not find UPI input field");
            // Dump page to debug
            const bodyText = await driver.findElement(By.tagName('body')).getText();
            const lines = bodyText.split('\n').filter((l: string) => l.trim()).slice(0, 30);
            console.log("  Page content:");
            lines.forEach((l: string) => console.log(`    | ${l}`));
        }
        await takeScreenshot(driver, '10_vpa_entered');

        // === Step 11: Click Proceed / Pay / Verify ===
        console.log("\n💰 Step 11: Click pay/proceed/verify...");
        const payFinClicked = await findAndClick(driver, "Proceed to pay / Verify / Pay", [
            "//*[contains(text(), 'Proceed to pay')]",
            "//button[contains(., 'Proceed')]",
            "//button[contains(., 'Pay')]",
            "//button[contains(., 'Verify')]",
            "//button[contains(., 'Confirm')]",
            "//*[contains(text(), 'Pay ')]",
            "//*[contains(text(), 'Verify')]"
        ]);
        if (payFinClicked) {
            console.log("  ⏳ Waiting for payment processing...");
            await driver.sleep(10000);
        }
        await takeScreenshot(driver, '11_payment_initiated');

        // === Step 12: Final state ===
        console.log("\n📋 Step 12: Final state...");
        const currentUrl = await driver.getCurrentUrl();
        console.log(`  Current URL: ${currentUrl}`);

        const bodyText2 = await driver.findElement(By.tagName('body')).getText();
        const lines2 = bodyText2.split('\n').filter((l: string) => l.trim().length > 0).slice(0, 40);
        console.log("  Page content:");
        lines2.forEach((l: string) => console.log(`    | ${l}`));

        await takeScreenshot(driver, '12_final');

        // === CAPTURE NETWORK LOGS ===
        console.log("\n📡 Capturing network logs...");
        const logs = await driver.manage().logs().get(logging.Type.PERFORMANCE);
        const networkLogs: any[] = [];

        for (const entry of logs) {
            try {
                const msg = JSON.parse(entry.message);
                if (msg?.message?.method === 'Network.requestWillBeSent' &&
                    msg?.message?.params?.request?.url) {
                    const url = msg.message.params.request.url;
                    if (url.includes('/api/v2/') || url.includes('juspay') || url.includes('payment') || url.includes('monet') || url.includes('order')) {
                        networkLogs.push({
                            url: url,
                            method: msg.message.params.request.method,
                            postData: msg.message.params.request.postData ?
                                (msg.message.params.request.postData.length > 1200 ?
                                    msg.message.params.request.postData.substring(0, 1200) + '...' :
                                    msg.message.params.request.postData) : undefined
                        });
                    }
                }
            } catch { }
        }

        fs.writeFileSync('network_logs.json', JSON.stringify(networkLogs, null, 2));
        console.log(`  Saved ${networkLogs.length} relevant API calls`);

        // Print unique POST endpoints
        const uniquePostUrls = [...new Set(networkLogs
            .filter(l => l.method === 'POST')
            .map(l => {
                try { return new URL(l.url).pathname; } catch { return l.url; }
            })
        )];
        console.log("\n📊 POST API Endpoints:");
        uniquePostUrls.forEach(u => console.log(`  • ${u}`));

        // Highlight payment-related APIs with body
        const paymentApis = networkLogs.filter(l =>
            l.method === 'POST' && (l.url.includes('juspay') || l.url.includes('payment') || l.url.includes('monet') || l.url.includes('order'))
        );
        if (paymentApis.length > 0) {
            console.log("\n💳 Payment API calls with bodies:");
            paymentApis.forEach(l => {
                try {
                    const pathname = new URL(l.url).pathname;
                    console.log(`  • POST ${pathname}`);
                    if (l.postData) {
                        const parsed = JSON.parse(l.postData);
                        if (parsed.methodName) console.log(`    methodName: ${parsed.methodName}`);
                        console.log(`    Body: ${l.postData.substring(0, 400)}`);
                    }
                } catch {
                    console.log(`  • POST ${l.url}`);
                }
            });
        }

    } catch (err) {
        console.error("❌ Script Error:", err);
        await takeScreenshot(driver, 'error_state');
    } finally {
        await driver.quit();
    }
}

main();
