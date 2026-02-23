
import { Builder, Browser, By, Key, until } from 'selenium-webdriver';
import 'chromedriver';

(async function example() {
    let driver = await new Builder().forBrowser(Browser.CHROME).build();
    try {
        await driver.get('https://www.urbancompany.com');
        await driver.wait(until.elementLocated(By.tagName('body')), 10000);
        await driver.sleep(5000);

        // Filter by Aria Label found in previous step
        // "Button Double Tap to perform action"
        let buttons = await driver.findElements(By.css('[aria-label="Button Double Tap to perform action"]'));
        console.log(`Found ${buttons.length} buttons with matching aria-label.`);

        if (buttons.length >= 1) {
            // Based on X coordinates, we expect the profile to be the right-most, or at least one of them.
            // Let's sort them by x coordinate just to be sure
            let buttonsWithRect = [];
            for (let b of buttons) {
                let r = await b.getRect();
                buttonsWithRect.push({ element: b, x: r.x });
            }
            buttonsWithRect.sort((a, b) => b.x - a.x); // Descending X

            let profileBtn = buttonsWithRect[0].element; // Right-most
            console.log(`Clicking the right-most button at X=${buttonsWithRect[0].x}`);

            await profileBtn.click();
            await driver.sleep(2000);

            // Search for "Login" text now visible
            let text = await driver.findElement(By.tagName('body')).getText();
            if (text.includes('Login')) {
                console.log("Found 'Login' text!");

                // Try to click the specific "Login" item
                // It might be in a dropdown
                let loginItems = await driver.findElements(By.xpath("//*[starts-with(text(), 'Login')]"));
                if (loginItems.length > 0) {
                    console.log(`Found ${loginItems.length} elements with text 'Login'. Clicking the first visible successfully...`);
                    for (let item of loginItems) {
                        if (await item.isDisplayed()) {
                            await item.click();
                            console.log("Clicked Login item.");
                            await driver.sleep(2000);
                            break;
                        }
                    }
                }
            }
        } else {
            // Fallback: try finding by generic class structure if aria-label fails in a fresh session
            let potentialProfiles = await driver.findElements(By.css('.r-1i6wzkk.r-1udh08x.r-1awozwy'));
            // This is partial class match based on previous output
            // [div] Class='css-175oi2r r-1i6wzkk r-1udh08x r-1awozwy r-18u37iz r-1777fci r-12vffkv'
            console.log(`Fallback: Found ${potentialProfiles.length} potential profiles by class.`);
        }

    } catch (err) {
        console.error("An error occurred:", err);
    } finally {
        await driver.quit();
    }
})();
