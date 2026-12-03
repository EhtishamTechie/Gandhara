import { useHeroCards } from '../../hooks/useApi';
import HeroSection from '../HeroSection';
import HeroCards from './HeroCards';

/** Category cards from the admin panel; the slideshow when there are none. */
const HomeHero = () => {
  const { data: cards, isPending } = useHeroCards();

  if (isPending) return <HeroCards.Skeleton />;
  return cards?.length > 0 ? <HeroCards cards={cards} /> : <HeroSection />;
};

export default HomeHero;
