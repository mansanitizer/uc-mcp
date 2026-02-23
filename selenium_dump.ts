
import { Builder, Browser, By, Key, until } from 'selenium-webdriver';
import 'chromedriver';
import fs from 'fs';

(async function example() {
    let driver = await new Builder().forBrowser(Browser.CHROME).build();
    try {
        await driver.get('https://www.urbancompany.com');
        await driver.wait(until.elementLocated(By.tagName('body')), 10000);

        // enhance page load wait
        await driver.sleep(5000);

        let body = await driver.findElement(By.tagName('body'));
        let html = await body.getAttribute('innerHTML');

        fs.writeFileSync('uc_body.html', html);
        console.log("Dumped body HTML to uc_body.html");

    } finally {
        await driver.quit();
    }
})();
