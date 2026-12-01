
import mongoose from 'mongoose';
import dotenv from 'dotenv';

dotenv.config();

const ids = [
  '6b0ba4c8520c412a40e21414',
  '6b0ba70265c04abec8dca624',
];

try {
  await mongoose.connect(process.env.MONGODB_URI);

  const records = await mongoose.connection
    .collection('blueprints')
    .find({
      _id: {
        $in: ids.map(id => new mongoose.Types.ObjectId(id)),
      },
    })
    .toArray();

  for (const record of records) {
    console.log('\nBLUEPRINT:', record._id.toString());
    console.log('VERSION:', record.version);
    console.log('STATUS:', record.status);
    console.log('UPDATED:', record.updatedAt);
    console.log('HEARTBEAT:', record.heartbeatAt);
    console.log('LEASE:', record.leaseExpiresAt);
    console.log('STEPS:');
    console.log(JSON.stringify(record.steps, null, 2));
  }
} finally {
  await mongoose.disconnect();
}
