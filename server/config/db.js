import mongoose from 'mongoose';

// Safe to log: host and database name only — never the credentials from the URI.
export function describeConnection() {
  const c = mongoose.connection;
  return { host: c.host, port: c.port, database: c.name, state: ['disconnected', 'connected', 'connecting', 'disconnecting'][c.readyState] ?? 'unknown' };
}

export async function connectDB() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is not set. Copy .env.example to .env and configure it.');
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
  // Make sure unique indexes (email, USN, employeeId) exist before the API accepts writes.
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  const { host, database } = describeConnection();
  console.log(`MongoDB connected: host=${host} database=${database}`);
  console.log(`Collections used: ${Object.values(mongoose.models).map((m) => m.collection.name).join(', ')}`);
  if (database === 'test')
    console.warn('WARNING: connected to the default "test" database. Put the database name in MONGODB_URI (e.g. ...mongodb.net/pathpilot?...) so your data lands in the database you expect.');
}
