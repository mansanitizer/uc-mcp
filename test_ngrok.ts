import ngrok from '@ngrok/ngrok';
import dotenv from 'dotenv';
dotenv.config();

async function test() {
    try {
        console.log("Starting ngrok test...");
        console.log("Token check:", process.env.NGROK_AUTHTOKEN ? "PRESENT" : "MISSING");
        const listener = await ngrok.connect({
            addr: 3456,
            authtoken: process.env.NGROK_AUTHTOKEN
        });
        console.log("Tunnel success:", listener.url());
        await listener.close();
    } catch (e) {
        console.error("Ngrok test failed:", e);
    }
}

test();
