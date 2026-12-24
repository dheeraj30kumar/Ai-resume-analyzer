# Node.js 22 Alpine base image
FROM node:22-alpine

# Install FFmpeg for compressing uploaded and legacy interview recordings.
RUN apk add --no-cache ffmpeg

# Set working directory
WORKDIR /app

# Copy package files
COPY package*.json ./

# Install production dependencies
RUN npm ci --omit=dev

# Copy application source code
COPY . .

# Backend port
EXPOSE 5000

# Start backend
CMD ["npm", "start"]