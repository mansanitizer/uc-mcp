
import { Builder, Browser, By, Key, until, WebElement } from 'selenium-webdriver';
import 'chromedriver';
import fs from 'fs';

const PROFILE_XPATH = '/html/body/main/section/div/div[1]/div/div/div/div/div[1]/div/div/div/div[6]/div/div/div/div/div[2]/div/div/div/div[2]/div/div/div[2]/button/div';

(async function example() {
    console.log("Starting full login flow...");
    let driver = await new Builder().forBrowser(Browser.CHROME).build();
    try {
        await driver.manage().window().maximize();
        await driver.get('https://www.urbancompany.com');
        await driver.wait(until.elementLocated(By.tagName('body')), 20000);
        await driver.sleep(5000); // Allow time for initial popup closures if any

        // 1. Click Profile
        console.log(`Clicking profile using XPath...`);
        let profileBtn = await driver.wait(until.elementLocated(By.xpath(PROFILE_XPATH)), 10000);
        await profileBtn.click();
        await driver.sleep(2000);

        // 2. Click Login
        console.log("Looking for 'Login' option...");
        let loginElements = await driver.findElements(By.xpath("//*[contains(text(), 'Login') or contains(text(), 'Log in')]"));
        let loginClicked = false;
        for (let loginEl of loginElements) {
            if (await loginEl.isDisplayed()) {
                await loginEl.click();
                console.log("Clicked 'Login' text.");
                loginClicked = true;
                break;
            }
        }

        if (!loginClicked) {
            console.error("Could not find/click visible Login text!");
            return;
        }

        await driver.sleep(3000);

        // 3. Find Phone Number Input
        console.log("Looking for phone number input...");
        // Usually type="tel" or type="number" or placeholder="Enter mobile number"
        let phoneInput: WebElement | null = null;
        try {
            phoneInput = await driver.findElement(By.css('input[type="tel"]'));
        } catch (e) {
            try {
                phoneInput = await driver.findElement(By.css('input[placeholder*="mobile"]'));
            } catch (e2) {
                try {
                    // Fallback: any input that is visible
                    let inputs = await driver.findElements(By.tagName('input'));
                    for (let inp of inputs) {
                        if (await inp.isDisplayed()) {
                            phoneInput = inp;
                            break;
                        }
                    }
                } catch (e3) { }
            }
        }

        if (phoneInput) {
            console.log("Found phone input. Entering number...");
            // Use a dummy number for now or ask user?
            // Let's just enter something to trigger the "Get OTP" button state if needed
            // But for automation we need the real number.
            // I will just highlight it for now or wait for user input equivalent (which I don't have)
            // I'll print that I found it.

            let placeholder = await phoneInput.getAttribute('placeholder');
            console.log(`Input Placeholder: ${placeholder}`);

            // Take a screenshot of the login modal
            let shot = await driver.takeScreenshot();
            fs.writeFileSync('login_modal_open.png', shot, 'base64');
            console.log("Saved login_modal_open.png");

        } else {
            console.error("Could not find phone number input!");
            let shot = await driver.takeScreenshot();
            fs.writeFileSync('login_modal_fail.png', shot, 'base64');
        }

    } catch (err) {
        console.error("An error occurred:", err);
    } finally {
        await driver.quit();
    }
})();
