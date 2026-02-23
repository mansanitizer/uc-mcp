// using global fetch

const BASE_URL = 'http://localhost:3456';

async function call(method: string, endpoint: string, body?: any) {
    console.log(`\n👉 ${method} ${endpoint}`);
    try {
        const res = await fetch(`${BASE_URL}${endpoint}`, {
            method,
            headers: { 'Content-Type': 'application/json' },
            body: body ? JSON.stringify(body) : undefined,
        });
        const data = await res.json() as any;
        if (data.success) {
            console.log('✅ Success:', data.message || 'OK');
            if (data.slots) console.log(`   Found ${data.slots.length} slots`);
            if (data.amount) console.log(`   Amount: ${data.amount}`);
            if (data.vpa) console.log(`   VPA: ${data.vpa}`);
            if (data.finalUrl) console.log(`   Final URL: ${data.finalUrl}`);
        } else {
            console.log('❌ Error:', data.error);
            console.log('   State:', data.state);
        }
        return data;
    } catch (e: any) {
        console.log('❌ Network Error:', e.message);
    }
}

async function main() {
    console.log('🚀 Testing Booking API Flow...');

    // 1. Start
    await call('POST', '/start', { headful: false });

    // 2. Add Service
    await call('POST', '/add-service', { duration: 1 });

    // 3. Get Slots
    const slotsRes = await call('GET', '/slots');
    if (!slotsRes?.success || !slotsRes.slots?.length) {
        console.log('⚠️ No slots found, aborting.');
        return;
    }

    // 4. Select Slot (index 0)
    await call('POST', '/select-slot', { index: 0 });

    // 5. Summary
    await call('GET', '/summary');

    // 6. Pay
    await call('POST', '/pay', { vpa: '7378666101@ptaxis' });

    console.log('\n✨ Booking flow complete!');

    // Optional: Stop session
    // await call('POST', '/stop');
}

main();
