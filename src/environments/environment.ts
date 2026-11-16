export interface Environment {
  production: boolean;
  appUrl: string;
}

export const environment: Environment = {
  production: false,
  appUrl: 'http://localhost:4200',
};
