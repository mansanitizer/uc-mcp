
import { Builder, Browser, By, Key, until } from 'selenium-webdriver';
import 'chromedriver';

(async function example() {
    let driver = await new Builder().forBrowser(Browser.CHROME).build();
    try {
        await driver.get('https://www.urbancompany.com');
        await driver.wait(until.elementLocated(By.tagName('body')), 10000);
        await driver.sleep(5000);

        // Find all links and buttons
        let elements = await driver.findElements(By.css('a, button, div[role="button"]'));
        console.log(`Found ${elements.length} interactive elements.`);

        for (let el of elements) {
            let text = await el.getText();
            // Clean up text
            text = text.replace(/\s+/g, ' ').trim();
            if (text.length > 0 && text.length < 30) {
                console.log(`Element: <${await el.getTagName()}> Text: "${text}"`);
                if (/login|sign\s*up/i.test(text)) {
                    console.log("^^^ POTENTIAL MATCH ^^^");
                }
            }
        }

    } catch (err) {
        console.error("An error occurred:", err);
    } finally {
        await driver.quit();
    }
})();
