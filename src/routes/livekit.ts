import { Router } from 'express';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import { requireAuth } from '../middleware/auth.js';
import { livekitConfig } from '../config/livekit.js';
import { AccessToken, type AccessTokenOptions } from 'livekit-server-sdk';

const router = Router();

// Issue a LiveKit access token for a given roomName
router.post('/token', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { roomName } = req.body as { roomName?: string };

    if (!roomName || typeof roomName !== 'string') {
      res.status(400).json({ message: 'roomName is required' });
      return;
    }

    const user = req.user;
    if (!user) {
      res.status(401).json({ message: 'Unauthorized' });
      return;
    }

    const options: AccessTokenOptions = {
      identity: user.id,
    };
    if (user.email) {
      options.name = user.email;
    }

    const token = new AccessToken(
      livekitConfig.apiKey,
      livekitConfig.apiSecret,
      options,
    );

    token.addGrant({
      room: roomName,
      roomJoin: true,
      canPublish: true,
      canSubscribe: true,
    });

    const jwt = await token.toJwt();

    res.json({
      token: jwt,
      roomName,
      wsUrl: livekitConfig.wsUrl,
    });
  } catch (error) {
    console.error('LiveKit token error:', error);
    res.status(500).json({ message: 'Failed to create LiveKit token' });
  }
});

export { router as livekitRouter };
