
import fs from 'fs';
import path from 'path';

const AUTH_FILE = 'auth_state.json';
const ENV_FILE = '.env';

// Read auth file
if (!fs.existsSync(AUTH_FILE)) {
    console.error(`Error: ${AUTH_FILE} not found`);
    process.exit(1);
}

const authData = JSON.parse(fs.readFileSync(AUTH_FILE, 'utf8'));
const cookies = authData.cookies || [];

// Extract values
const tokenCookie = cookies.find((c: any) => c.name === '_uc_user_access_token');
const deviceCookie = cookies.find((c: any) => c.name === '_uca_uuid');
const sessionCookie = cookies.find((c: any) => c.name === '_uca_session_id');

const token = tokenCookie ? decodeURIComponent(tokenCookie.value) : '';
const deviceId = deviceCookie ? deviceCookie.value : '';
const sessionId = sessionCookie ? sessionCookie.value : '';

if (!token) {
    console.warn("Warning: Could not find _uc_user_access_token in cookies");
}

console.log(`Token: ${token.substring(0, 10)}...`);
console.log(`Device ID: ${deviceId}`);
console.log(`Session ID: ${sessionId}`);

// Read existing .env if it exists
let envContent = '';
if (fs.existsSync(ENV_FILE)) {
    envContent = fs.readFileSync(ENV_FILE, 'utf8');
}

// Update or Append keys
const updateKey = (key: string, val: string) => {
    const regex = new RegExp(`^${key}=.*`, 'm');
    if (regex.test(envContent)) {
        envContent = envContent.replace(regex, `${key}=${val}`);
    } else {
        envContent += `\n${key}=${val}`;
    }
};

updateKey('UC_BEARER_TOKEN', token);
updateKey('UC_DEVICE_ID', deviceId);
updateKey('UC_SESSION_ID', sessionId);

fs.writeFileSync(ENV_FILE, envContent.trim() + '\n');
console.log(`Updated ${ENV_FILE}`);
