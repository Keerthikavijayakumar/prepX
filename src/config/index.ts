import { config } from 'dotenv';

// Load environment variables
config();

interface Config {
  port: number;
  nodeEnv: string;
}

const getConfig = (): Config => {
  return {
    port: Number(process.env.PORT) || 4000,
    nodeEnv: process.env.NODE_ENV || 'development',
  };
};

export const appConfig = getConfig();