
import { Builder, Browser, By, Key, until } from 'selenium-webdriver';
import 'chromedriver';

(async function example() {
    let driver = await new Builder().forBrowser(Browser.CHROME).build();
    try {
        await driver.get('https://www.urbancompany.com');
        await driver.wait(until.elementLocated(By.tagName('body')), 10000);
        await driver.sleep(5000);

        // Try to find the menu/login section
        console.log("Looking for 'menuSearch'...");
        // We can try to find by ID if the React allows it, but the dump showed 'id="menuSearch"' on a div.
        // However, Selenium might not see it if it's dynamic or I need to be careful with CSS selectors.

        // In the dump: <div ... id="menuSearch">
        let menu = await driver.findElements(By.id('menuSearch'));
        if (menu.length > 0) {
            console.log("Found #menuSearch. Clicking it...");
            await menu[0].click();
            await driver.sleep(2000);

            // Now check for Login text again
            let bodyText = await driver.findElement(By.tagName('body')).getText();
            if (bodyText.includes("Login") || bodyText.includes("Log in")) {
                console.log("Found 'Login' text after clicking menu!");

                // Find the specific element
                let loginParams = await driver.findElements(By.xpath("//*[text()='Login' or text()='Log in']"));
                if (loginParams.length > 0) {
                    console.log("Clicking Login button...");
                    await loginParams[0].click();
                    await driver.sleep(2000);
                    console.log("Clicked Login. Checking for input fields...");

                    // Check if we are on a login modal/page
                    // usually asks for phone number
                    let inputs = await driver.findElements(By.tagName('input'));
                    console.log(`Found ${inputs.length} inputs.`);
                }
            } else {
                console.log("Still didn't find 'Login' text.");
            }
        } else {
            console.log("#menuSearch not clear. Trying generic 'Login' xpath again just in case.");
        }

    } catch (err) {
        console.error("An error occurred:", err);
    } finally {
        await driver.quit();
    }
})();
