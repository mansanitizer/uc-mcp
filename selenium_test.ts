
import { Builder, Browser, By, Key, until } from 'selenium-webdriver';
import 'chromedriver';
import fs from 'fs';

(async function example() {
    console.log("Initializing browser...");
    let driver = await new Builder().forBrowser(Browser.CHROME).build();
    try {
        console.log("Navigating to Urban Company...");
        await driver.get('https://www.urbancompany.com');
        console.log("Page title is: " + await driver.getTitle());

        // Wait for body to be present
        await driver.wait(until.elementLocated(By.tagName('body')), 10000);

        // Look for login buttons
        // Common selectors: specific text, specific classes
        // UC often uses "Login" or "Log in".

        let loginButtons = await driver.findElements(By.xpath("//*[contains(text(), 'Login') or contains(text(), 'Log in')]"));
        console.log(`Found ${loginButtons.length} potential login buttons.`);

        for (let btn of loginButtons) {
            let text = await btn.getText();
            let tagName = await btn.getTagName();
            let classes = await btn.getAttribute("class");
            console.log(`Button: Tag=${tagName}, Text='${text}', Class='${classes}'`);
        }

        // Capture screenshot
        let image = await driver.takeScreenshot();
        fs.writeFileSync('login_page.png', image, 'base64');
        console.log("Screenshot saved to login_page.png");

    } catch (err) {
        console.error("An error occurred:", err);
    } finally {
        await driver.quit();
    }
})();
