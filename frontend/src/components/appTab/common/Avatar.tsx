import React from 'react';
import { Image } from 'react-native';

type Props = {
  size?: number;
  uri?: string;
  name: string;
};

export const Avatar: React.FC<Props> = ({ uri }) => {
  if (uri) {
    return (
      <Image
        source={{ uri }}
        style={{ width: 20, height: 20, borderRadius: 20 }}
      />
    );
  }

  return (
    <Image
      style={{ width: 20, height: 20, borderRadius: 20 }}
      source={require("../../../../assets/images/default_ava.jpg")}
    />
  );
};
