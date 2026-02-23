
import { Builder, Browser, By, Key, until } from 'selenium-webdriver';
import 'chromedriver';

(async function example() {
    let driver = await new Builder().forBrowser(Browser.CHROME).build();
    try {
        await driver.get('https://www.urbancompany.com');
        await driver.wait(until.elementLocated(By.tagName('body')), 10000);
        await driver.sleep(5000);

        // Get all elements in the header / top area
        // Usually header is a <header> tag or a div at the top
        let header = await driver.findElements(By.tagName('header'));
        let rootElement = header.length > 0 ? header[0] : await driver.findElement(By.tagName('body'));

        // Find all clickable elements (a, button, div with explicit role)
        // We can also filter by location (y coordinate < 100)
        let elements = await rootElement.findElements(By.css('*'));

        console.log("Scanning top elements...");
        for (let el of elements) {
            try {
                let rect = await el.getRect();
                if (rect.y < 150 && rect.width > 10 && rect.height > 10) {
                    let tagName = await el.getTagName();
                    let cls = await el.getAttribute('class');
                    let text = await el.getText();
                    let ariaLabel = await el.getAttribute('aria-label');

                    // Clean up text
                    text = text.replace(/\s+/g, ' ').trim();

                    // Log potential candidates
                    if (cls.includes('icon') || cls.includes('profile') || cls.includes('user') || ariaLabel || text === 'Login') {
                        console.log(`[${tagName}] Class='${cls}' Text='${text}' Aria='${ariaLabel}' X=${rect.x} Y=${rect.y}`);
                    }

                    // Also log generic clickable items in right corner
                    if (rect.x > 800) { // Assuming desktop width, right side
                        console.log(`[RIGHT_SIDE_CANDIDATE] [${tagName}] Class='${cls}' Text='${text}' X=${rect.x} Y=${rect.y}`);
                    }
                }
            } catch (e) {
                // Element might be stale
            }
        }

    } catch (err) {
        console.error("An error occurred:", err);
    } finally {
        await driver.quit();
    }
})();
