
import { Builder, Browser, By, Key, until } from 'selenium-webdriver';
import 'chromedriver';
import fs from 'fs';

(async function example() {
    let driver = await new Builder().forBrowser(Browser.CHROME).build();
    try {
        await driver.get('https://www.urbancompany.com');
        await driver.wait(until.elementLocated(By.tagName('body')), 10000);
        await driver.sleep(5000);

        let menu = await driver.findElement(By.id('menuSearch'));
        // Find clickable child
        let clickables = await menu.findElements(By.css('[role="button"], [tabindex="0"]'));
        console.log(`Found ${clickables.length} clickables inside menuSearch.`);

        if (clickables.length > 0) {
            await clickables[0].click();
            console.log("Clicked first clickable in menuSearch.");
            await driver.sleep(2000);

            let bodyText = await driver.findElement(By.tagName('body')).getText();
            fs.writeFileSync('body_text.txt', bodyText);
            console.log("Dumped body text to body_text.txt");

            // Check for Login/Sign up
            if (bodyText.match(/Login|Log in|Sign up|Continue/i)) {
                console.log("Found Login/Sign up related text!");
            } else {
                console.log("No obvious login text found.");
            }
        }

    } catch (err) {
        console.error("An error occurred:", err);
    } finally {
        await driver.quit();
    }
})();
