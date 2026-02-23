
import { Builder, Browser, By, Key, until, WebElement } from 'selenium-webdriver';
import 'chromedriver';
import fs from 'fs';

const PROFILE_XPATH = '/html/body/main/section/div/div[1]/div/div/div/div/div[1]/div/div/div/div[6]/div/div/div/div/div[2]/div/div/div/div[2]/div/div/div[2]/button/div';
const PHONE_NUMBER = '7378666101';
const OTP_FILE = 'otp.txt';
const AUTH_FILE = 'auth_state.json';

(async function example() {
    console.log("Starting login flow with phone number...");
    let driver = await new Builder().forBrowser(Browser.CHROME).build();
    try {
        await driver.manage().window().maximize();
        await driver.get('https://www.urbancompany.com');
        await driver.wait(until.elementLocated(By.tagName('body')), 20000);
        await driver.sleep(5000);

        // 1. Click Profile
        console.log(`Clicking profile...`);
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

        // 3. Enter Phone Number
        console.log("Locating phone input...");
        let phoneInput = await driver.wait(until.elementLocated(By.xpath("//input[@placeholder='Enter your phone number' or @type='tel']")), 5000);

        console.log(`Entering phone number: ${PHONE_NUMBER}`);
        await phoneInput.sendKeys(PHONE_NUMBER);
        await driver.sleep(1000);

        // 4. Handle Captcha / Wait for Continue
        console.log("Checking for Cloudflare Captcha...");
        // We can try to click the checkbox if found, but better to wait for user or wait for it to disappear/verified
        // Check if iframe exists
        let iframes = await driver.findElements(By.xpath("//iframe[contains(@src, 'challenges.cloudflare.com')]"));
        if (iframes.length > 0) {
            console.log("Cloudflare Challenge detected!");
            console.log("PLEASE SOLVE THE CAPTCHA MANUALLY IN THE BROWSER WINDOW.");

            // Try to click it?
            try {
                await driver.switchTo().frame(iframes[0]);
                let checkbox = await driver.findElement(By.id('checkbox'));
                await checkbox.click();
                console.log("Attempted to click captcha checkbox.");
                await driver.switchTo().defaultContent();
            } catch (e) {
                console.log("Could not auto-click captcha. Waiting for user...");
                await driver.switchTo().defaultContent();
            }
        }

        console.log("Waiting for 'Continue' button to be enabled...");
        let continueBtn = await driver.findElement(By.xpath("//button[div[contains(text(), 'Continue')]] | //div[contains(text(), 'Continue')]/parent::button"));

        // Wait until enabled
        await driver.wait(async () => {
            let isEnabled = await continueBtn.isEnabled();
            let classes = await continueBtn.getAttribute('class');
            return isEnabled && !classes.includes('disabled'); // Check logic
        }, 60000, "Timed out waiting for Continue button to be enabled");

        await continueBtn.click();
        console.log("Clicked Continue button.");
        await driver.sleep(3000); // Wait for OTP screen

        // Take screenshot of OTP screen
        let shot = await driver.takeScreenshot();
        fs.writeFileSync('otp_screen.png', shot, 'base64');
        console.log("Saved otp_screen.png. Waiting for OTP...");

        // 5. Wait for OTP file
        console.log(`Waiting for ${OTP_FILE} to be created...`);

        // Remove old otp file if exists
        if (fs.existsSync(OTP_FILE)) {
            fs.unlinkSync(OTP_FILE);
        }

        let otp = '';
        let waited = 0;
        while (waited < 300) { // Wait 5 minutes max
            if (fs.existsSync(OTP_FILE)) {
                otp = fs.readFileSync(OTP_FILE, 'utf8').trim();
                if (otp.length >= 4) {
                    console.log(`Found OTP: ${otp}`);
                    break;
                }
            }
            await driver.sleep(2000);
            waited += 2;
            if (waited % 10 === 0) console.log(`Still waiting for OTP... (${waited}s)`);
        }

        if (!otp) {
            console.error("Timed out waiting for OTP file.");
            return;
        }

        // 6. Enter OTP
        console.log("Entering OTP...");
        let otpInputs = await driver.findElements(By.css('input[autocomplete="one-time-code"], input[aria-label="Please enter verification code. Digit 1"], input'));

        // Filter visible ones
        let visibleInputs = [];
        for (let inp of otpInputs) {
            if (await inp.isDisplayed()) visibleInputs.push(inp);
        }
        otpInputs = visibleInputs;

        if (otpInputs.length > 1) {
            console.log(`Found ${otpInputs.length} inputs. Assuming split OTP.`);
            for (let i = 0; i < otp.length && i < otpInputs.length; i++) {
                await otpInputs[i].sendKeys(otp[i]);
                await driver.sleep(100);
            }
        } else if (otpInputs.length === 1) {
            console.log("Found single input for OTP.");
            await otpInputs[0].sendKeys(otp);
        } else {
            console.error("No OTP inputs found!");
            return;
        }

        await driver.sleep(1000);
        // Might auto-submit or need click
        console.log("Checking for Verify/Login button...");
        try {
            let verifyBtn = await driver.findElement(By.xpath("//button[contains(text(), 'Login') or contains(text(), 'Verify')]"));
            if (await verifyBtn.isDisplayed()) {
                await verifyBtn.click();
                console.log("Clicked Verify/Login.");
            }
        } catch (e) {
            console.log("No visible Verify button found, maybe auto-submitted?");
        }

        await driver.sleep(5000); // Wait for login to complete

        // 7. Dump Cookies/State
        console.log("Dumping auth state...");
        let cookies = await driver.manage().getCookies();
        let localStorage = await driver.executeScript("return window.localStorage;");

        let authState = {
            cookies: cookies,
            localStorage: localStorage
        };

        fs.writeFileSync(AUTH_FILE, JSON.stringify(authState, null, 2));
        console.log(`Saved auth state to ${AUTH_FILE}`);

        let loggedInShot = await driver.takeScreenshot();
        fs.writeFileSync('logged_in.png', loggedInShot, 'base64');

    } catch (err) {
        console.error("An error occurred:", err);
        try {
            let failShot = await driver.takeScreenshot();
            fs.writeFileSync('login_fail_2.png', failShot, 'base64');
        } catch (e) { }
    } finally {
        // await driver.quit(); // Keep open for debugging? Script ends process anyway usually unless we wait.
        // But for saving state we are done.
        await driver.quit();
    }
})();
