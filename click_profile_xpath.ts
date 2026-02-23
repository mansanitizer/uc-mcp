
import { Builder, Browser, By, Key, until } from 'selenium-webdriver';
import 'chromedriver';
import fs from 'fs';

const PROFILE_XPATH = '/html/body/main/section/div/div[1]/div/div/div/div/div[1]/div/div/div/div[6]/div/div/div/div/div[2]/div/div/div/div[2]/div/div/div[2]/button/div';

(async function example() {
    console.log("Starting with specific XPath...");
    let driver = await new Builder().forBrowser(Browser.CHROME).build();
    try {
        await driver.manage().window().maximize();
        await driver.get('https://www.urbancompany.com');
        await driver.wait(until.elementLocated(By.tagName('body')), 20000);
        await driver.sleep(5000);

        console.log(`Looking for element at XPath: ${PROFILE_XPATH}`);

        // Wait for the element specifically
        // We might need to handle the case where it's not immediately clickable or found
        try {
            let el = await driver.wait(until.elementLocated(By.xpath(PROFILE_XPATH)), 10000);
            console.log("Found element via XPath!");

            // Scroll to it just in case
            await driver.executeScript("arguments[0].scrollIntoView(true);", el);
            await driver.sleep(500);

            // Click
            try {
                await el.click();
                console.log("Clicked element.");
            } catch (clickErr) {
                console.log("Normal click failed. Trying JS click.");
                await driver.executeScript("arguments[0].click();", el);
                console.log("JS Click executed.");
            }

            await driver.sleep(2000);

            // Check for Login text
            let bodyText = await driver.findElement(By.tagName('body')).getText();
            if (bodyText.includes("Login") || bodyText.includes("Log in")) {
                console.log("SUCCESS: 'Login' text is now visible.");

                // Now find the actual 'Login' button/link in the dropdown/menu
                // It is likely a div or span with text 'Login'
                let loginElements = await driver.findElements(By.xpath("//*[contains(text(), 'Login') or contains(text(), 'Log in')]"));
                console.log(`Found ${loginElements.length} potential Login text elements.`);

                for (let loginEl of loginElements) {
                    if (await loginEl.isDisplayed()) {
                        console.log("Clicking visible login element...");
                        await loginEl.click();
                        console.log("Clicked Login.");
                        await driver.sleep(2000);

                        // Keep driver open or dump state?
                        // Let's dump the body to see if we see "Enter your phone number"
                        let newBody = await driver.findElement(By.tagName('body')).getText();
                        if (newBody.includes("Enter your phone number") || newBody.includes("OTP")) {
                            console.log("Looks like we are on the login modal/page now.");
                        }
                        break;
                    }
                }

            } else {
                console.log("Could not find 'Login' text after clicking profile.");
                // Capture screenshot
                let shot = await driver.takeScreenshot();
                fs.writeFileSync('xpath_click_fail.png', shot, 'base64');
                console.log("Saved xpath_click_fail.png");
            }

        } catch (e) {
            console.error("Could not find element with that XPath within 10s.");
            let shot = await driver.takeScreenshot();
            fs.writeFileSync('xpath_not_found.png', shot, 'base64');
        }

    } catch (err) {
        console.error("An error occurred:", err);
    } finally {
        await driver.quit();
    }
})();
