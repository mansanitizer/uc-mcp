
import { Builder, Browser, By, Key, until, WebElement } from 'selenium-webdriver';
import 'chromedriver';
import fs from 'fs';

(async function example() {
    console.log("Starting...");
    let driver = await new Builder().forBrowser(Browser.CHROME).setChromeOptions(/*... if needed */).build();
    try {
        await driver.manage().window().maximize();
        console.log("Navigating...");
        await driver.get('https://www.urbancompany.com');
        await driver.wait(until.elementLocated(By.tagName('body')), 20000);
        console.log("Page loaded. Waiting 5s...");
        await driver.sleep(5000);

        // 1. Find profile button candidates
        // Strategy: Look for the specific aria-label which is uniqueish
        let label = "Button Double Tap to perform action";
        let buttons = await driver.findElements(By.css(`[aria-label="${label}"]`));
        console.log(`Found ${buttons.length} elements with aria-label="${label}"`);

        let profileBtn: WebElement | null = null;

        if (buttons.length > 0) {
            // Sort by X descending
            let buttonsWithRect = [];
            for (let b of buttons) {
                try {
                    let r = await b.getRect();
                    buttonsWithRect.push({ element: b, x: r.x, y: r.y });
                    console.log(`Candidate at X=${r.x} Y=${r.y}`);
                } catch (e) {
                    console.log("Error getting rect for button");
                }
            }
            buttonsWithRect.sort((a, b) => b.x - a.x);

            if (buttonsWithRect.length > 0) {
                profileBtn = buttonsWithRect[0].element;
                console.log(`Selected right-most button at X=${buttonsWithRect[0].x}`);
            }
        } else {
            console.log("No aria-label matches. Trying broad class search used before...");
            // Fallback to the class string seen in the dump earlier
            // css-175oi2r r-1i6wzkk r-1udh08x r-1awozwy r-18u37iz r-1777fci r-12vffkv
            // We can match parts of it
            let candidates = await driver.findElements(By.css('.r-1i6wzkk.r-1udh08x.r-1awozwy'));
            console.log(`Fallback found ${candidates.length} candidates.`);

            let buttonsWithRect = [];
            for (let b of candidates) {
                try {
                    let r = await b.getRect();
                    // Filter for top right
                    if (r.y < 100 && r.x > 500) {
                        buttonsWithRect.push({ element: b, x: r.x });
                    }
                } catch (e) { }
            }
            buttonsWithRect.sort((a, b) => b.x - a.x);
            if (buttonsWithRect.length > 0) {
                profileBtn = buttonsWithRect[0].element;
                console.log(`Selected fallback right-most at X=${buttonsWithRect[0].x}`);
            }
        }

        if (profileBtn) {
            console.log("Attempting to click profile button...");
            try {
                await profileBtn.click();
                console.log("Clicked using standard click.");
            } catch (e) {
                console.log("Standard click failed, trying JS click...");
                await driver.executeScript("arguments[0].click();", profileBtn);
                console.log("Clicked using JS.");
            }

            await driver.sleep(2000);

            // Take screenshot
            let image = await driver.takeScreenshot();
            fs.writeFileSync('post_click_profile.png', image, 'base64');
            console.log("Saved post_click_profile.png");

            // Check for "Login"
            let bodyText = await driver.findElement(By.tagName('body')).getText();
            if (bodyText.includes("Login") || bodyText.includes("Log in")) {
                console.log("SUCCESS: Found 'Login' text.");
                // Find the Login element to click
                let loginLinks = await driver.findElements(By.xpath("//*[text()='Login' or text()='Log in']"));
                console.log(`Found ${loginLinks.length} 'Login' text elements.`);

                for (let l of loginLinks) {
                    if (await l.isDisplayed()) {
                        console.log("Clicking visible Login link...");
                        await l.click();
                        console.log("Clicked Login link.");
                        await driver.sleep(2000);
                        // Take another screenshot
                        let img2 = await driver.takeScreenshot();
                        fs.writeFileSync('login_modal.png', img2, 'base64');
                        console.log("Saved login_modal.png");
                        break;
                    }
                }

            } else {
                console.log("Still no 'Login' text found.");
            }

        } else {
            console.log("Could not identify profile button.");
        }

    } catch (err) {
        console.error("CRITICAL ERROR:", err);
    } finally {
        await driver.quit();
        console.log("Driver quit.");
    }
})();
