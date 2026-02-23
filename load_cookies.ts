
import { Builder, Browser, By, Key, until } from 'selenium-webdriver';
import 'chromedriver';
import fs from 'fs';

const COOKIES_FILE = 'cookies.json';
const AUTH_FILE = 'auth_state.json';

const TARGET_URL = 'https://www.urbancompany.com';
const COOKIE_DOMAIN = '.urbancompany.com';

(async function example() {
    console.log("Loading auth from cookies...");
    let driver = await new Builder().forBrowser(Browser.CHROME).build();
    try {
        // 1. Visit the domain first
        console.log(`Navigating to ${TARGET_URL}...`);
        await driver.get(TARGET_URL);
        // We navigate to a 404 page or something simple to set the domain context, 
        // but the homepage is fine.

        // 2. Read cookies file
        if (!fs.existsSync(COOKIES_FILE)) {
            console.error(`Error: ${COOKIES_FILE} not found!`);
            return;
        }

        let cookiesText = fs.readFileSync(COOKIES_FILE, 'utf8');
        let cookies = [];
        try {
            cookies = JSON.parse(cookiesText);
        } catch (e) {
            console.error(`Error parsing ${COOKIES_FILE}:`, e);
            return;
        }

        if (!Array.isArray(cookies) || cookies.length === 0) {
            console.error("No valid cookies found in file.");
            return;
        }

        // 3. Add cookies to driver
        console.log(`Adding ${cookies.length} cookies...`);
        for (let c of cookies) {
            // Selenium expects name, value, path, domain, secure, httpOnly, expiry
            // Usually minimal needed: name, value, path, domain
            let newCookie: any = {
                name: c.name,
                value: c.value,
                path: c.path || '/',
                domain: c.domain || COOKIE_DOMAIN,
                secure: c.secure !== undefined ? c.secure : true,
                httpOnly: c.httpOnly !== undefined ? c.httpOnly : false
            };

            // Expiry handling if present
            if (c.expiry || c.expirationDate) {
                newCookie.expiry = Math.floor(c.expiry || c.expirationDate);
            }

            try {
                await driver.manage().addCookie(newCookie);
            } catch (err) {
                console.warn(`Failed to add cookie ${c.name}:`, err.message);
            }
        }

        // 4. Refresh to apply state
        console.log("Refreshing page using new cookies...");
        await driver.navigate().refresh();
        await driver.sleep(5000); // Wait for load

        // 5. Verification
        let bodyText = await driver.findElement(By.tagName('body')).getText();
        if (bodyText.includes("Logout") || bodyText.includes("Profile") || !bodyText.includes("Login")) {
            console.log("Login likely successful!");
        } else {
            console.log("Warning: Login verification inconclusive. Check screenshot.");
        }

        // Dump full state for later scripts
        let fullCookies = await driver.manage().getCookies();
        let localStorage = await driver.executeScript("return window.localStorage;");

        let authState = {
            cookies: fullCookies,
            localStorage: localStorage
        };

        fs.writeFileSync(AUTH_FILE, JSON.stringify(authState, null, 2));
        console.log(`Saved auth state to ${AUTH_FILE}`);

        // Screenshot
        let shot = await driver.takeScreenshot();
        fs.writeFileSync('cookie_login_result.png', shot, 'base64');
        console.log("Saved cookie_login_result.png");

    } catch (err) {
        console.error("An error occurred:", err);
    } finally {
        await driver.quit();
    }
})();
